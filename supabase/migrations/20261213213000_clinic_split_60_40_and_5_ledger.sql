-- Nova regra comercial de clínicas parceiras (decisão do proprietário, 13/12/2026):
-- - Consultas: 60% Planta y Raíz / 40% Clínica
-- - Serviços e Exames da clínica (agendados, pagos e realizados): 5% Planta y Raíz / 95% Clínica
-- + Registro financeiro dedicado no painel da clínica (/clinica/painel).

-- 1. Atualiza percentuais padrão na tabela de contatos/configuração da clínica (sem apagar dados)
UPDATE public.partner_clinic_contacts
SET split_doctor_pct = 0,
    split_clinic_pct = 40,
    exam_doctor_pct = 0,
    exam_clinic_pct = 95
WHERE clinic_id IS NOT NULL;

-- 2. Atualiza trigger clinic_booking_split com os novos padrões (60% Planta y Raíz / 40% Clínica em consultas; 5% Planta y Raíz / 95% Clínica em exames)
CREATE OR REPLACE FUNCTION public.clinic_booking_split() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  d numeric;
  c numeric;
BEGIN
  IF new.status IN ('refunded', 'cancelled') THEN
    UPDATE public.clinic_booking_splits SET status = 'cancelado', updated_at = now()
     WHERE booking_id = new.id AND status IN ('a_repassar', 'a_cobrar');
  ELSIF new.kind = 'exame' AND new.paid_at IS NULL AND new.status = 'reserved' THEN
    UPDATE public.clinic_booking_splits SET status = 'cancelado', updated_at = now()
     WHERE booking_id = new.id AND status = 'a_cobrar';
  ELSIF (new.paid_at IS NOT NULL AND new.status IN ('paid', 'done')) OR (new.kind = 'exame' AND new.status = 'done') THEN
    SELECT CASE WHEN new.kind = 'exame' THEN k.exam_doctor_pct ELSE k.split_doctor_pct END,
           CASE WHEN new.kind = 'exame' THEN k.exam_clinic_pct ELSE k.split_clinic_pct END
      INTO d, c
      FROM public.partner_clinic_contacts k
     WHERE k.clinic_id = new.clinic_id;

    d := round(new.amount * coalesce(d, 0) / 100, 2);
    c := round(new.amount * coalesce(c, CASE WHEN new.kind = 'exame' THEN 95 ELSE 40 END) / 100, 2);

    INSERT INTO public.clinic_booking_splits (booking_id, gross, doctor_amount, clinic_amount, platform_amount, status)
    VALUES (
      new.id,
      new.amount,
      d,
      c,
      round(new.amount - d - c, 2),
      CASE WHEN new.paid_at IS NULL THEN 'a_cobrar' ELSE 'a_repassar' END
    )
    ON CONFLICT (booking_id) DO UPDATE
      SET status = 'a_cobrar', updated_at = now()
      WHERE clinic_booking_splits.status = 'cancelado' AND excluded.status = 'a_cobrar';
  END IF;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'clinic_booking_split: %', sqlstate;
  RETURN NULL;
END; $$;

-- 3. Tabela de registro financeiro no painel da clínica (consultas 60/40 e serviços/exames 5/95)
CREATE TABLE IF NOT EXISTS public.clinic_finance_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id uuid NOT NULL REFERENCES public.partner_clinics(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('consulta', 'exame')),
  service_name text NOT NULL,
  reference_code text,
  performed_date date NOT NULL DEFAULT (now() AT TIME ZONE 'America/Sao_Paulo')::date,
  gross_amount numeric(12,2) NOT NULL CHECK (gross_amount > 0),
  platform_pct numeric(5,2) NOT NULL,
  clinic_pct numeric(5,2) NOT NULL,
  platform_amount numeric(12,2) NOT NULL,
  clinic_amount numeric(12,2) NOT NULL,
  status text NOT NULL DEFAULT 'realizado' CHECK (status IN ('agendado', 'pago', 'realizado', 'repassado', 'cancelado')),
  notes text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_clinic_finance_entries_clinic_date
  ON public.clinic_finance_entries (clinic_id, performed_date DESC);

ALTER TABLE public.clinic_finance_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "clinic_finance_entries_rpc_only" ON public.clinic_finance_entries;
CREATE POLICY "clinic_finance_entries_rpc_only" ON public.clinic_finance_entries
  FOR ALL USING (false) WITH CHECK (false);

-- 4. RPC: listar registros financeiros manuais da clínica por período
CREATE OR REPLACE FUNCTION public.clinic_finance_entries_list(_clinic uuid, _from date, _to date)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public._is_clinic_staff(_clinic) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'id', e.id,
      'kind', e.kind,
      'service_name', e.service_name,
      'reference_code', e.reference_code,
      'performed_date', e.performed_date,
      'gross_amount', e.gross_amount,
      'platform_pct', e.platform_pct,
      'clinic_pct', e.clinic_pct,
      'platform_amount', e.platform_amount,
      'clinic_amount', e.clinic_amount,
      'status', e.status,
      'notes', e.notes,
      'created_at', e.created_at
    ) ORDER BY e.performed_date DESC, e.created_at DESC)
    FROM public.clinic_finance_entries e
    WHERE e.clinic_id = _clinic
      AND e.performed_date BETWEEN _from AND _to
  ), '[]'::jsonb);
END;
$$;

-- 5. RPC: registrar nova consulta (60% Planta y Raíz / 40% Clínica) ou serviço/exame (5% Planta y Raíz / 95% Clínica)
CREATE OR REPLACE FUNCTION public.clinic_finance_entry_create(
  _clinic uuid,
  _kind text,
  _service_name text,
  _gross_amount numeric,
  _performed_date date DEFAULT NULL,
  _status text DEFAULT 'realizado',
  _reference_code text DEFAULT NULL,
  _notes text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
  v_kind text := CASE WHEN lower(trim(coalesce(_kind, ''))) = 'consulta' THEN 'consulta' ELSE 'exame' END;
  v_name text := left(trim(coalesce(_service_name, '')), 140);
  v_gross numeric(12,2) := round(coalesce(_gross_amount, 0)::numeric, 2);
  v_plat_pct numeric(5,2) := CASE WHEN v_kind = 'consulta' THEN 60.00 ELSE 5.00 END;
  v_clin_pct numeric(5,2) := CASE WHEN v_kind = 'consulta' THEN 40.00 ELSE 95.00 END;
  v_plat_amt numeric(12,2);
  v_clin_amt numeric(12,2);
  v_status text := CASE WHEN _status IN ('agendado', 'pago', 'realizado', 'repassado', 'cancelado') THEN _status ELSE 'realizado' END;
BEGIN
  IF NOT public._is_clinic_staff(_clinic) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  IF length(v_name) < 2 THEN
    RAISE EXCEPTION 'Informe o nome do serviço ou consulta';
  END IF;
  IF v_gross <= 0 THEN
    RAISE EXCEPTION 'Valor deve ser maior que zero';
  END IF;

  v_plat_amt := round(v_gross * v_plat_pct / 100.0, 2);
  v_clin_amt := round(v_gross - v_plat_amt, 2);

  INSERT INTO public.clinic_finance_entries (
    clinic_id, kind, service_name, reference_code, performed_date,
    gross_amount, platform_pct, clinic_pct, platform_amount, clinic_amount,
    status, notes, created_by
  )
  VALUES (
    _clinic, v_kind, v_name, nullif(left(trim(coalesce(_reference_code, '')), 60), ''),
    coalesce(_performed_date, (now() AT TIME ZONE 'America/Sao_Paulo')::date),
    v_gross, v_plat_pct, v_clin_pct, v_plat_amt, v_clin_amt,
    v_status, nullif(left(trim(coalesce(_notes, '')), 600), ''), auth.uid()
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

-- 6. RPC: atualizar status de um registro financeiro (agendado -> pago -> realizado -> repassado / cancelado)
CREATE OR REPLACE FUNCTION public.clinic_finance_entry_set_status(_clinic uuid, _id uuid, _status text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public._is_clinic_staff(_clinic) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  IF _status NOT IN ('agendado', 'pago', 'realizado', 'repassado', 'cancelado') THEN
    RAISE EXCEPTION 'Status inválido';
  END IF;
  UPDATE public.clinic_finance_entries
     SET status = _status, updated_at = now()
   WHERE id = _id AND clinic_id = _clinic;
  RETURN FOUND;
END;
$$;

GRANT EXECUTE ON FUNCTION public.clinic_finance_entries_list(uuid, date, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.clinic_finance_entry_create(uuid, text, text, numeric, date, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.clinic_finance_entry_set_status(uuid, uuid, text) TO authenticated;
