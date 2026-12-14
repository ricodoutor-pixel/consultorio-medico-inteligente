-- Regra comercial diferenciada por clínica (decisão do proprietário, 13/12/2026):
-- 1) Exclusivo 1Cor (slug = '1cor-umcor-barueri-alphaville'):
--    - Consultas: 60% Planta y Raíz / 40% Clínica (0% médico separado)
--    - Serviços e Exames (agendados, pagos e realizados): 5% Planta y Raíz / 95% Clínica (0% médico separado)
-- 2) Todas as demais clínicas parceiras (padrão geral):
--    - Todos os serviços (consultas e exames): 60% Médico / 20% Planta y Raíz / 20% Clínica

-- 1. Adiciona colunas de repasse médico na tabela de registros financeiros
ALTER TABLE public.clinic_finance_entries
  ADD COLUMN IF NOT EXISTS doctor_pct numeric(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS doctor_amount numeric(12,2) NOT NULL DEFAULT 0;

-- 2. Ajusta defaults e registros em partner_clinic_contacts
ALTER TABLE public.partner_clinic_contacts
  ALTER COLUMN split_doctor_pct SET DEFAULT 60,
  ALTER COLUMN split_clinic_pct SET DEFAULT 20,
  ALTER COLUMN exam_doctor_pct SET DEFAULT 60,
  ALTER COLUMN exam_clinic_pct SET DEFAULT 20;

-- Demais clínicas: 60% médico / 20% clínica / 20% Planta y Raíz em tudo
UPDATE public.partner_clinic_contacts k
SET split_doctor_pct = 60,
    split_clinic_pct = 20,
    exam_doctor_pct = 60,
    exam_clinic_pct = 20
FROM public.partner_clinics c
WHERE c.id = k.clinic_id
  AND c.slug <> '1cor-umcor-barueri-alphaville';

-- Exclusivo 1Cor: 60% Planta y Raíz / 40% clínica em consultas; 5% Planta y Raíz / 95% clínica em exames
UPDATE public.partner_clinic_contacts k
SET split_doctor_pct = 0,
    split_clinic_pct = 40,
    exam_doctor_pct = 0,
    exam_clinic_pct = 95
FROM public.partner_clinics c
WHERE c.id = k.clinic_id
  AND c.slug = '1cor-umcor-barueri-alphaville';

-- 3. Atualiza trigger clinic_booking_split respeitando 1Cor (60/40 e 5/95) vs demais clínicas (60/20/20 em todos serviços)
CREATE OR REPLACE FUNCTION public.clinic_booking_split() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_slug text;
  v_is_1cor boolean := false;
  d_pct numeric;
  c_pct numeric;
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
    SELECT slug INTO v_slug FROM public.partner_clinics WHERE id = new.clinic_id;
    v_is_1cor := (v_slug = '1cor-umcor-barueri-alphaville');

    SELECT CASE WHEN new.kind = 'exame' THEN k.exam_doctor_pct ELSE k.split_doctor_pct END,
           CASE WHEN new.kind = 'exame' THEN k.exam_clinic_pct ELSE k.split_clinic_pct END
      INTO d_pct, c_pct
      FROM public.partner_clinic_contacts k
     WHERE k.clinic_id = new.clinic_id;

    IF d_pct IS NULL OR c_pct IS NULL THEN
      IF v_is_1cor THEN
        d_pct := 0;
        c_pct := CASE WHEN new.kind = 'exame' THEN 95 ELSE 40 END;
      ELSE
        d_pct := 60;
        c_pct := 20;
      END IF;
    END IF;

    d := round(new.amount * d_pct / 100.0, 2);
    c := round(new.amount * c_pct / 100.0, 2);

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

-- 4. RPC: retorna a regra de repasse vigente da clínica
CREATE OR REPLACE FUNCTION public.clinic_split_policy(_clinic uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_slug text;
  v_is_1cor boolean := false;
  v_cd numeric;
  v_cc numeric;
  v_ed numeric;
  v_ec numeric;
BEGIN
  IF NOT public._is_clinic_staff(_clinic) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  SELECT slug INTO v_slug FROM public.partner_clinics WHERE id = _clinic;
  v_is_1cor := (v_slug = '1cor-umcor-barueri-alphaville');

  SELECT split_doctor_pct, split_clinic_pct, exam_doctor_pct, exam_clinic_pct
    INTO v_cd, v_cc, v_ed, v_ec
    FROM public.partner_clinic_contacts
   WHERE clinic_id = _clinic;

  IF v_is_1cor THEN
    v_cd := coalesce(v_cd, 0);
    v_cc := coalesce(v_cc, 40);
    v_ed := coalesce(v_ed, 0);
    v_ec := coalesce(v_ec, 95);
  ELSE
    v_cd := coalesce(v_cd, 60);
    v_cc := coalesce(v_cc, 20);
    v_ed := coalesce(v_ed, 60);
    v_ec := coalesce(v_ec, 20);
  END IF;

  RETURN jsonb_build_object(
    'is_1cor', v_is_1cor,
    'consulta', jsonb_build_object(
      'doctor_pct', v_cd,
      'clinic_pct', v_cc,
      'platform_pct', round(100 - v_cd - v_cc, 2)
    ),
    'exame', jsonb_build_object(
      'doctor_pct', v_ed,
      'clinic_pct', v_ec,
      'platform_pct', round(100 - v_ed - v_ec, 2)
    )
  );
END;
$$;

-- 5. Atualiza RPC de listagem para incluir doctor_pct e doctor_amount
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
      'doctor_pct', e.doctor_pct,
      'platform_pct', e.platform_pct,
      'clinic_pct', e.clinic_pct,
      'doctor_amount', e.doctor_amount,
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

-- 6. Atualiza RPC de criação aplicando regra exclusiva 1Cor vs padrão 60/20/20 das demais clínicas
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
  v_slug text;
  v_is_1cor boolean := false;
  v_kind text := CASE WHEN lower(trim(coalesce(_kind, ''))) = 'consulta' THEN 'consulta' ELSE 'exame' END;
  v_name text := left(trim(coalesce(_service_name, '')), 140);
  v_gross numeric(12,2) := round(coalesce(_gross_amount, 0)::numeric, 2);
  v_doc_pct numeric(5,2);
  v_clin_pct numeric(5,2);
  v_plat_pct numeric(5,2);
  v_doc_amt numeric(12,2);
  v_clin_amt numeric(12,2);
  v_plat_amt numeric(12,2);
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

  SELECT slug INTO v_slug FROM public.partner_clinics WHERE id = _clinic;
  v_is_1cor := (v_slug = '1cor-umcor-barueri-alphaville');

  SELECT CASE WHEN v_kind = 'exame' THEN k.exam_doctor_pct ELSE k.split_doctor_pct END,
         CASE WHEN v_kind = 'exame' THEN k.exam_clinic_pct ELSE k.split_clinic_pct END
    INTO v_doc_pct, v_clin_pct
    FROM public.partner_clinic_contacts k
   WHERE k.clinic_id = _clinic;

  IF v_doc_pct IS NULL OR v_clin_pct IS NULL THEN
    IF v_is_1cor THEN
      v_doc_pct := 0.00;
      v_clin_pct := CASE WHEN v_kind = 'exame' THEN 95.00 ELSE 40.00 END;
    ELSE
      v_doc_pct := 60.00;
      v_clin_pct := 20.00;
    END IF;
  END IF;

  v_plat_pct := round(100.00 - v_doc_pct - v_clin_pct, 2);
  v_doc_amt := round(v_gross * v_doc_pct / 100.0, 2);
  v_clin_amt := round(v_gross * v_clin_pct / 100.0, 2);
  v_plat_amt := round(v_gross - v_doc_amt - v_clin_amt, 2);

  INSERT INTO public.clinic_finance_entries (
    clinic_id, kind, service_name, reference_code, performed_date,
    gross_amount, doctor_pct, platform_pct, clinic_pct,
    doctor_amount, platform_amount, clinic_amount,
    status, notes, created_by
  )
  VALUES (
    _clinic, v_kind, v_name, nullif(left(trim(coalesce(_reference_code, '')), 60), ''),
    coalesce(_performed_date, (now() AT TIME ZONE 'America/Sao_Paulo')::date),
    v_gross, v_doc_pct, v_plat_pct, v_clin_pct,
    v_doc_amt, v_plat_amt, v_clin_amt,
    v_status, nullif(left(trim(coalesce(_notes, '')), 600), ''), auth.uid()
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.clinic_split_policy(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.clinic_finance_entries_list(uuid, date, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.clinic_finance_entry_create(uuid, text, text, numeric, date, text, text, text) TO authenticated;
