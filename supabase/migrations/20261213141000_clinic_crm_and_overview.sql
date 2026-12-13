-- Clinic CRM contacts & Doctoralia-style overview RPCs (2026-12-13)
CREATE TABLE IF NOT EXISTS public.clinic_crm_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id uuid NOT NULL REFERENCES public.partner_clinics(id) ON DELETE CASCADE,
  name text NOT NULL,
  contact_type text NOT NULL DEFAULT 'paciente'
    CHECK (contact_type IN ('paciente', 'medico', 'convenio', 'fornecedor', 'parceiro', 'lead')),
  stage text NOT NULL DEFAULT 'novo'
    CHECK (stage IN ('novo', 'em_contato', 'agendado', 'fidelizado', 'arquivado')),
  phone text,
  email text,
  notes text,
  source text NOT NULL DEFAULT 'manual',
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_clinic_crm_contacts_clinic ON public.clinic_crm_contacts (clinic_id, updated_at DESC);

ALTER TABLE public.clinic_crm_contacts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "clinic_crm_no_direct_client" ON public.clinic_crm_contacts;
CREATE POLICY "clinic_crm_no_direct_client" ON public.clinic_crm_contacts
  FOR ALL USING (false) WITH CHECK (false);

-- Helper check: caller is admin or member of _clinic
CREATE OR REPLACE FUNCTION public._is_clinic_staff(_clinic uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.clinic_members WHERE clinic_id = _clinic AND user_id = auth.uid()
  ) OR EXISTS (
    SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'admin'
  );
$$;

-- 1. List CRM contacts + captured leads (without exposing patient phone from leads)
CREATE OR REPLACE FUNCTION public.clinic_crm_list(_clinic uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_slug text;
  v_contacts jsonb;
  v_leads jsonb;
BEGIN
  IF NOT public._is_clinic_staff(_clinic) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  SELECT slug INTO v_slug FROM public.partner_clinics WHERE id = _clinic;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id,
    'name', c.name,
    'contact_type', c.contact_type,
    'stage', c.stage,
    'phone', c.phone,
    'email', c.email,
    'notes', c.notes,
    'source', c.source,
    'created_at', c.created_at,
    'updated_at', c.updated_at
  ) ORDER BY c.updated_at DESC), '[]'::jsonb)
  INTO v_contacts
  FROM public.clinic_crm_contacts c
  WHERE c.clinic_id = _clinic;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', l.id,
    'name', coalesce(nullif(trim(l.name), ''), 'Visitante'),
    'perfil', coalesce(l.metadata->>'perfil', 'Interessado'),
    'canal', coalesce(l.metadata->>'canal', 'site'),
    'created_at', l.created_at
  ) ORDER BY l.created_at DESC), '[]'::jsonb)
  INTO v_leads
  FROM (
    SELECT id, name, metadata, created_at
    FROM public.leads
    WHERE source = 'clinica:' || coalesce(v_slug, '')
    ORDER BY created_at DESC
    LIMIT 100
  ) l;

  RETURN jsonb_build_object('contacts', v_contacts, 'leads', v_leads);
END;
$$;

-- 2. Upsert a clinic CRM contact
CREATE OR REPLACE FUNCTION public.clinic_crm_upsert(
  _clinic uuid,
  _id uuid DEFAULT NULL,
  _name text DEFAULT '',
  _contact_type text DEFAULT 'paciente',
  _stage text DEFAULT 'novo',
  _phone text DEFAULT NULL,
  _email text DEFAULT NULL,
  _notes text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
  v_name text := left(trim(coalesce(_name, '')), 120);
BEGIN
  IF NOT public._is_clinic_staff(_clinic) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  IF length(v_name) < 2 THEN
    RAISE EXCEPTION 'Nome muito curto';
  END IF;

  IF _id IS NOT NULL THEN
    UPDATE public.clinic_crm_contacts
    SET name = v_name,
        contact_type = coalesce(nullif(_contact_type, ''), contact_type),
        stage = coalesce(nullif(_stage, ''), stage),
        phone = nullif(left(trim(coalesce(_phone, '')), 40), ''),
        email = nullif(left(trim(coalesce(_email, '')), 160), ''),
        notes = nullif(left(trim(coalesce(_notes, '')), 1000), ''),
        updated_at = now()
    WHERE id = _id AND clinic_id = _clinic
    RETURNING id INTO v_id;
    IF v_id IS NULL THEN
      RAISE EXCEPTION 'Contato não encontrado';
    END IF;
    RETURN v_id;
  ELSE
    INSERT INTO public.clinic_crm_contacts (clinic_id, name, contact_type, stage, phone, email, notes, created_by)
    VALUES (
      _clinic,
      v_name,
      coalesce(nullif(_contact_type, ''), 'paciente'),
      coalesce(nullif(_stage, ''), 'novo'),
      nullif(left(trim(coalesce(_phone, '')), 40), ''),
      nullif(left(trim(coalesce(_email, '')), 160), ''),
      nullif(left(trim(coalesce(_notes, '')), 1000), ''),
      auth.uid()
    )
    RETURNING id INTO v_id;
    RETURN v_id;
  END IF;
END;
$$;

-- 3. Delete a clinic CRM contact
CREATE OR REPLACE FUNCTION public.clinic_crm_delete(_clinic uuid, _id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public._is_clinic_staff(_clinic) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  DELETE FROM public.clinic_crm_contacts WHERE id = _id AND clinic_id = _clinic;
  RETURN FOUND;
END;
$$;

-- 4. Clinic executive overview stats (Doctoralia-style KPIs)
CREATE OR REPLACE FUNCTION public.clinic_overview_stats(_clinic uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_slug text;
  v_hours text;
  v_services_count int;
  v_doctor_name text;
  v_doctor_crm text;
  v_city text;
  v_state text;
  v_total_30d int;
  v_done_30d int;
  v_noshow_30d int;
  v_leads_count int;
  v_crm_count int;
BEGIN
  IF NOT public._is_clinic_staff(_clinic) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  SELECT slug, opening_hours, coalesce(jsonb_array_length(services), 0), doctor_name, doctor_crm, city, state
  INTO v_slug, v_hours, v_services_count, v_doctor_name, v_doctor_crm, v_city, v_state
  FROM public.partner_clinics WHERE id = _clinic;

  SELECT
    count(*) FILTER (WHERE status IN ('paid', 'reserved', 'done')),
    count(*) FILTER (WHERE status = 'done'),
    count(*) FILTER (WHERE attendance = 'no_show')
  INTO v_total_30d, v_done_30d, v_noshow_30d
  FROM public.clinic_bookings
  WHERE clinic_id = _clinic AND scheduled_at >= now() - interval '30 days';

  SELECT count(*) INTO v_leads_count
  FROM public.leads WHERE source = 'clinica:' || coalesce(v_slug, '');

  SELECT count(*) INTO v_crm_count
  FROM public.clinic_crm_contacts WHERE clinic_id = _clinic;

  RETURN jsonb_build_object(
    'opening_hours', v_hours,
    'services_count', v_services_count,
    'doctor_name', v_doctor_name,
    'doctor_crm', v_doctor_crm,
    'city', v_city,
    'state', v_state,
    'bookings_30d', coalesce(v_total_30d, 0),
    'done_30d', coalesce(v_done_30d, 0),
    'no_show_30d', coalesce(v_noshow_30d, 0),
    'leads_count', coalesce(v_leads_count, 0),
    'crm_contacts_count', coalesce(v_crm_count, 0)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.clinic_crm_list(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.clinic_crm_upsert(uuid, uuid, text, text, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.clinic_crm_delete(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.clinic_overview_stats(uuid) TO authenticated;
