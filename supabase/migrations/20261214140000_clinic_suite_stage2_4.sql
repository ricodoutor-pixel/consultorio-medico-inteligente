-- Painel das clínicas, etapas 2 e 4 (14/12/2026), autorizadas pelo proprietário.
-- 2) confirmação de presença pela resposta "1"; resumo diário (só números) para a gestão.
-- 4) escala de profissionais e salas; séries e conferência de pagamentos para o painel.

ALTER TABLE public.clinic_bookings ADD COLUMN IF NOT EXISTS confirmed_at timestamptz;

-- Chave de telefone brasileira: sem 55 e sem o nono dígito (DDD + 8 dígitos).
CREATE OR REPLACE FUNCTION public._br_phone_key(_raw text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  WITH d AS (SELECT regexp_replace(coalesce(_raw, ''), '\D', '', 'g') AS v),
  n AS (SELECT CASE WHEN length(v) IN (12, 13) AND left(v, 2) = '55' THEN substr(v, 3) ELSE v END AS v FROM d)
  SELECT CASE
    WHEN length(v) = 11 AND substr(v, 3, 1) = '9' THEN left(v, 2) || substr(v, 4)
    WHEN length(v) = 10 THEN v
    ELSE NULL END
  FROM n;
$$;

-- Paciente respondeu "1" ao lembrete: confirma o próximo horário pago (até 26 h) deste telefone.
-- Só o servidor (robô do WhatsApp) chama; devolve o mínimo para a resposta, sem dado clínico.
CREATE OR REPLACE FUNCTION public.clinic_confirm_by_phone(_phone text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_key text := public._br_phone_key(_phone);
  v_id uuid;
  v_at timestamptz;
  v_clinic text;
BEGIN
  IF v_key IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT b.id, b.scheduled_at, c.name INTO v_id, v_at, v_clinic
    FROM public.clinic_bookings b JOIN public.partner_clinics c ON c.id = b.clinic_id
   WHERE b.status = 'paid' AND b.attendance IS NULL
     AND b.scheduled_at > now() AND b.scheduled_at <= now() + interval '26 hours'
     AND public._br_phone_key(b.patient_whatsapp) = v_key
   ORDER BY b.scheduled_at
   LIMIT 1
   FOR UPDATE OF b;
  IF v_id IS NULL THEN
    RETURN NULL;
  END IF;
  UPDATE public.clinic_bookings SET confirmed_at = coalesce(confirmed_at, now()) WHERE id = v_id;
  RETURN jsonb_build_object('scheduled_at', v_at, 'clinic_name', v_clinic);
END;
$$;
REVOKE ALL ON FUNCTION public.clinic_confirm_by_phone(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.clinic_confirm_by_phone(text) TO service_role;

-- Resumo do dia para a gestão da clínica (só contagens e valores, nada de paciente).
CREATE OR REPLACE FUNCTION public.clinic_daily_summary(_clinic uuid, _day date)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH b AS (
    SELECT * FROM public.clinic_bookings
     WHERE clinic_id = _clinic
       AND (scheduled_at AT TIME ZONE 'America/Sao_Paulo')::date = _day
       AND status IN ('reserved', 'paid', 'done', 'paid_conflict')
  ), t AS (
    SELECT * FROM public.clinic_bookings
     WHERE clinic_id = _clinic
       AND (scheduled_at AT TIME ZONE 'America/Sao_Paulo')::date = _day + 1
       AND status = 'paid'
  )
  SELECT jsonb_build_object(
    'day', _day,
    'scheduled', (SELECT count(*) FROM b),
    'done', (SELECT count(*) FROM b WHERE status = 'done' OR attendance = 'attended'),
    'no_show', (SELECT count(*) FROM b WHERE attendance = 'no_show'),
    'tomorrow', (SELECT count(*) FROM t),
    'tomorrow_confirmed', (SELECT count(*) FROM t WHERE confirmed_at IS NOT NULL),
    'new_paid', (SELECT count(*) FROM public.clinic_bookings WHERE clinic_id = _clinic AND paid_at IS NOT NULL
                  AND (paid_at AT TIME ZONE 'America/Sao_Paulo')::date = _day),
    'paid_gross', (SELECT coalesce(sum(amount), 0) FROM public.clinic_bookings WHERE clinic_id = _clinic AND paid_at IS NOT NULL
                  AND (paid_at AT TIME ZONE 'America/Sao_Paulo')::date = _day),
    'pix_unpaid', (SELECT count(*) FROM public.clinic_bookings WHERE clinic_id = _clinic AND status IN ('pending_payment', 'cancelled')
                  AND paid_at IS NULL AND (created_at AT TIME ZONE 'America/Sao_Paulo')::date = _day)
  );
$$;
REVOKE ALL ON FUNCTION public.clinic_daily_summary(uuid, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.clinic_daily_summary(uuid, date) TO service_role;

-- Escala de profissionais e salas da unidade (independente da escala do prescritor externo).
CREATE TABLE IF NOT EXISTS public.clinic_staff_schedule (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id uuid NOT NULL REFERENCES public.partner_clinics(id) ON DELETE CASCADE,
  professional_name text NOT NULL CHECK (char_length(professional_name) BETWEEN 2 AND 120),
  role text NOT NULL DEFAULT 'medico' CHECK (role IN ('medico', 'enfermagem', 'tecnico', 'recepcao', 'outro')),
  council_id text CHECK (council_id IS NULL OR char_length(council_id) <= 40),
  weekday int NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_time time NOT NULL,
  end_time time NOT NULL,
  room text CHECK (room IS NULL OR char_length(room) <= 60),
  notes text CHECK (notes IS NULL OR char_length(notes) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_time > start_time)
);
CREATE INDEX IF NOT EXISTS idx_clinic_staff_schedule ON public.clinic_staff_schedule (clinic_id, weekday, start_time);
ALTER TABLE public.clinic_staff_schedule ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "clinic_staff_schedule_no_direct_client" ON public.clinic_staff_schedule;
CREATE POLICY "clinic_staff_schedule_no_direct_client" ON public.clinic_staff_schedule
  FOR ALL USING (false) WITH CHECK (false);

CREATE OR REPLACE FUNCTION public.clinic_schedule_list(_clinic uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public._is_clinic_staff(_clinic) THEN RAISE EXCEPTION 'forbidden'; END IF;
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'id', s.id, 'professional_name', s.professional_name, 'role', s.role, 'council_id', s.council_id,
      'weekday', s.weekday, 'start_time', to_char(s.start_time, 'HH24:MI'), 'end_time', to_char(s.end_time, 'HH24:MI'),
      'room', s.room, 'notes', s.notes) ORDER BY s.weekday, s.start_time, s.professional_name)
    FROM public.clinic_staff_schedule s WHERE s.clinic_id = _clinic), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.clinic_schedule_upsert(
  _clinic uuid, _id uuid, _name text, _role text, _council text, _weekday int, _start text, _end text, _room text, _notes text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_id uuid;
BEGIN
  IF NOT public._is_clinic_staff(_clinic) THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF _id IS NOT NULL THEN
    UPDATE public.clinic_staff_schedule SET
      professional_name = trim(_name), role = coalesce(nullif(_role, ''), role), council_id = nullif(trim(coalesce(_council, '')), ''),
      weekday = _weekday, start_time = _start::time, end_time = _end::time,
      room = nullif(trim(coalesce(_room, '')), ''), notes = nullif(trim(coalesce(_notes, '')), ''), updated_at = now()
     WHERE id = _id AND clinic_id = _clinic RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'not_found'; END IF;
    RETURN v_id;
  END IF;
  INSERT INTO public.clinic_staff_schedule (clinic_id, professional_name, role, council_id, weekday, start_time, end_time, room, notes)
  VALUES (_clinic, trim(_name), coalesce(nullif(_role, ''), 'medico'), nullif(trim(coalesce(_council, '')), ''), _weekday,
          _start::time, _end::time, nullif(trim(coalesce(_room, '')), ''), nullif(trim(coalesce(_notes, '')), ''))
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

-- Remove um turno da escala, por ação explícita da equipe no painel.
CREATE OR REPLACE FUNCTION public.clinic_schedule_delete(_clinic uuid, _id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public._is_clinic_staff(_clinic) THEN RAISE EXCEPTION 'forbidden'; END IF;
  DELETE FROM public.clinic_staff_schedule WHERE id = _id AND clinic_id = _clinic;
  RETURN FOUND;
END;
$$;

-- Números do painel: últimos 30 dias por dia e por serviço, mais a conferência de pagamentos.
CREATE OR REPLACE FUNCTION public.clinic_insights(_clinic uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_start date := (now() AT TIME ZONE 'America/Sao_Paulo')::date - 29;
BEGIN
  IF NOT public._is_clinic_staff(_clinic) THEN RAISE EXCEPTION 'forbidden'; END IF;
  RETURN jsonb_build_object(
    'daily', coalesce((
      SELECT jsonb_agg(jsonb_build_object('day', d::date, 'scheduled', coalesce(x.scheduled, 0), 'done', coalesce(x.done, 0), 'no_show', coalesce(x.no_show, 0), 'gross', coalesce(x.gross, 0)) ORDER BY d)
      FROM generate_series(v_start, v_start + 29, interval '1 day') d
      LEFT JOIN LATERAL (
        SELECT count(*) AS scheduled,
               count(*) FILTER (WHERE b.status = 'done' OR b.attendance = 'attended') AS done,
               count(*) FILTER (WHERE b.attendance = 'no_show') AS no_show,
               sum(b.amount) FILTER (WHERE b.paid_at IS NOT NULL) AS gross
          FROM public.clinic_bookings b
         WHERE b.clinic_id = _clinic AND b.status IN ('reserved', 'paid', 'done', 'paid_conflict')
           AND (b.scheduled_at AT TIME ZONE 'America/Sao_Paulo')::date = d::date
      ) x ON true), '[]'::jsonb),
    'by_service', coalesce((
      SELECT jsonb_agg(jsonb_build_object('service', s.service_name, 'count', s.n, 'gross', s.gross) ORDER BY s.n DESC)
      FROM (
        SELECT b.service_name, count(*) AS n, coalesce(sum(b.amount) FILTER (WHERE b.paid_at IS NOT NULL), 0) AS gross
          FROM public.clinic_bookings b
         WHERE b.clinic_id = _clinic AND b.status IN ('reserved', 'paid', 'done', 'paid_conflict')
           AND b.scheduled_at >= v_start
         GROUP BY 1 ORDER BY 2 DESC LIMIT 10
      ) s), '[]'::jsonb),
    'reconciliation', jsonb_build_object(
      'paid', (SELECT count(*) FROM public.clinic_bookings WHERE clinic_id = _clinic AND paid_at IS NOT NULL AND paid_at >= v_start),
      'paid_without_split', (SELECT count(*) FROM public.clinic_bookings b WHERE b.clinic_id = _clinic AND b.paid_at IS NOT NULL
          AND b.paid_at >= v_start AND b.status NOT IN ('refunded', 'cancelled')
          AND NOT EXISTS (SELECT 1 FROM public.clinic_booking_splits s WHERE s.booking_id = b.id)),
      'conflicts', (SELECT count(*) FROM public.clinic_bookings WHERE clinic_id = _clinic AND status = 'paid_conflict'),
      'refunded', (SELECT count(*) FROM public.clinic_bookings WHERE clinic_id = _clinic AND status = 'refunded' AND created_at >= v_start),
      'split_to_transfer', (SELECT coalesce(sum(s.clinic_amount), 0) FROM public.clinic_booking_splits s JOIN public.clinic_bookings b ON b.id = s.booking_id
          WHERE b.clinic_id = _clinic AND s.status = 'a_repassar'),
      'split_transferred', (SELECT coalesce(sum(s.clinic_amount), 0) FROM public.clinic_booking_splits s JOIN public.clinic_bookings b ON b.id = s.booking_id
          WHERE b.clinic_id = _clinic AND s.status = 'repassado')
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.clinic_schedule_list(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.clinic_schedule_upsert(uuid, uuid, text, text, text, int, text, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.clinic_schedule_delete(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.clinic_insights(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clinic_schedule_list(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.clinic_schedule_upsert(uuid, uuid, text, text, text, int, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.clinic_schedule_delete(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.clinic_insights(uuid) TO authenticated;
