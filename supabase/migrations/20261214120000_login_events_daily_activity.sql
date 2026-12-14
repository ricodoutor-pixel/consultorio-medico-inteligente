-- Registro de logins para o relatório diário do fundador (14/12/2026).
-- Guarda só quem entrou e quando (sem IP, aparelho ou dado clínico); apagado após 90 dias.
-- O registro de auditoria do Supabase Auth está desligado neste projeto, e auth.sessions
-- perde a linha no logout, por isso cada nova sessão é copiada aqui.

CREATE TABLE IF NOT EXISTS public.login_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL,
  session_id uuid UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_login_events_created ON public.login_events (created_at DESC);

ALTER TABLE public.login_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.login_events FROM anon, authenticated;
GRANT ALL ON public.login_events TO service_role;
DROP POLICY IF EXISTS "Admins leem login_events" ON public.login_events;
CREATE POLICY "Admins leem login_events" ON public.login_events
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role));

-- Nunca pode impedir um login: qualquer falha aqui é ignorada.
CREATE OR REPLACE FUNCTION public.record_login_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  BEGIN
    INSERT INTO public.login_events (user_id, session_id, created_at)
    VALUES (NEW.user_id, NEW.id, COALESCE(NEW.created_at, now()))
    ON CONFLICT (session_id) DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.record_login_event() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_session_created_login_event ON auth.sessions;
CREATE TRIGGER on_auth_session_created_login_event
  AFTER INSERT ON auth.sessions
  FOR EACH ROW EXECUTE FUNCTION public.record_login_event();

-- Sessões ainda abertas viram o ponto de partida do registro.
INSERT INTO public.login_events (user_id, session_id, created_at)
SELECT s.user_id, s.id, s.created_at FROM auth.sessions s
WHERE s.created_at > now() - interval '90 days'
ON CONFLICT (session_id) DO NOTHING;

-- Resumo de um dia (horário de Brasília), só para o servidor (service_role).
CREATE OR REPLACE FUNCTION public.daily_activity_summary(p_day date DEFAULT (now() AT TIME ZONE 'America/Sao_Paulo')::date)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_start timestamptz := (p_day::timestamp) AT TIME ZONE 'America/Sao_Paulo';
  v_end timestamptz := ((p_day + 1)::timestamp) AT TIME ZONE 'America/Sao_Paulo';
  v jsonb;
BEGIN
  DELETE FROM public.login_events WHERE created_at < now() - interval '90 days';

  WITH l AS (
    SELECT e.user_id,
      EXISTS (SELECT 1 FROM public.doctors d WHERE d.user_id = e.user_id) AS is_doctor,
      EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = e.user_id AND r.role = 'admin') AS is_admin
    FROM public.login_events e
    WHERE e.created_at >= v_start AND e.created_at < v_end
  )
  SELECT jsonb_build_object(
    'day', p_day,
    'logins_total', (SELECT count(*) FROM l),
    'logins_people', (SELECT count(DISTINCT user_id) FROM l),
    'logins_doctors', (SELECT count(DISTINCT user_id) FROM l WHERE is_doctor),
    'logins_patients', (SELECT count(DISTINCT user_id) FROM l WHERE NOT is_doctor AND NOT is_admin),
    'logins_admins', (SELECT count(DISTINCT user_id) FROM l WHERE is_admin AND NOT is_doctor),
    'signups_total', (SELECT count(*) FROM auth.users u WHERE u.created_at >= v_start AND u.created_at < v_end),
    'signups_doctors', (SELECT count(*) FROM public.doctors d WHERE d.created_at >= v_start AND d.created_at < v_end),
    'ot_paid', (SELECT count(*) FROM public.orientacao_tecnica_orders o WHERE o.status IN ('approved', 'completed') AND o.updated_at >= v_start AND o.updated_at < v_end),
    'ot_pix_unpaid', (SELECT count(*) FROM public.orientacao_tecnica_orders o WHERE o.status IN ('pending', 'expired') AND o.created_at >= v_start AND o.created_at < v_end),
    'consultations_paid', (SELECT count(*) FROM public.appointments a WHERE a.payment_status = 'paid' AND a.updated_at >= v_start AND a.updated_at < v_end)
  ) INTO v;
  RETURN v;
END;
$$;
REVOKE ALL ON FUNCTION public.daily_activity_summary(date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.daily_activity_summary(date) TO service_role;
