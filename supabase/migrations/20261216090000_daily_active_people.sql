-- Relatório diário: quantas pessoas usaram a plataforma no dia e nos últimos 10 dias (pedido do dono em 16/12/2026).
-- Só contagens; nenhum nome, e-mail ou telefone sai desta função.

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
    'consultations_paid', (SELECT count(*) FROM public.appointments a WHERE a.payment_status = 'paid' AND a.updated_at >= v_start AND a.updated_at < v_end),
    -- Pessoas que usaram a plataforma: entraram (login) ou seguiram com a sessão aberta (renovação) no período.
    'active_people', (SELECT count(DISTINCT x.user_id) FROM (
      SELECT e.user_id FROM public.login_events e WHERE e.created_at >= v_start AND e.created_at < v_end
      UNION SELECT s.user_id FROM auth.sessions s WHERE COALESCE(s.refreshed_at, s.updated_at, s.created_at) >= v_start AND COALESCE(s.refreshed_at, s.updated_at, s.created_at) < v_end
    ) x),
    'active_people_10d', (SELECT count(DISTINCT x.user_id) FROM (
      SELECT e.user_id FROM public.login_events e WHERE e.created_at >= v_end - interval '10 days' AND e.created_at < v_end
      UNION SELECT s.user_id FROM auth.sessions s WHERE COALESCE(s.refreshed_at, s.updated_at, s.created_at) >= v_end - interval '10 days' AND COALESCE(s.refreshed_at, s.updated_at, s.created_at) < v_end
      UNION SELECT u.id FROM auth.users u WHERE u.last_sign_in_at >= v_end - interval '10 days' AND u.last_sign_in_at < v_end
    ) x)
  ) INTO v;
  RETURN v;
END;
$$;
REVOKE ALL ON FUNCTION public.daily_activity_summary(date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.daily_activity_summary(date) TO service_role;
