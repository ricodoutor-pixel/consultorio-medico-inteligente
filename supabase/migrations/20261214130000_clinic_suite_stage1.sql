-- Painel das clínicas, etapa 1 (14/12/2026):
-- 1) funil do CRM com orçamento, Pix pendente, compareceu e retorno;
-- 2) biblioteca de protocolos da unidade (lida pela equipe e pela IA gestora da clínica).
-- Acesso só pela equipe da clínica (clinic_members) ou administrador, via RPC.

ALTER TABLE public.clinic_crm_contacts DROP CONSTRAINT IF EXISTS clinic_crm_contacts_stage_check;
ALTER TABLE public.clinic_crm_contacts ADD CONSTRAINT clinic_crm_contacts_stage_check
  CHECK (stage IN ('novo', 'em_contato', 'orcamento', 'pix_pendente', 'agendado', 'compareceu', 'retorno', 'fidelizado', 'arquivado'));

CREATE TABLE IF NOT EXISTS public.clinic_protocols (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id uuid NOT NULL REFERENCES public.partner_clinics(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 160),
  category text NOT NULL DEFAULT 'protocolo_clinico'
    CHECK (category IN ('protocolo_clinico', 'preparo_exame', 'regra_operacional', 'tabela_servicos')),
  content text NOT NULL CHECK (char_length(content) BETWEEN 2 AND 20000),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_clinic_protocols_clinic ON public.clinic_protocols (clinic_id, category, updated_at DESC);

ALTER TABLE public.clinic_protocols ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "clinic_protocols_no_direct_client" ON public.clinic_protocols;
CREATE POLICY "clinic_protocols_no_direct_client" ON public.clinic_protocols
  FOR ALL USING (false) WITH CHECK (false);

CREATE OR REPLACE FUNCTION public.clinic_protocols_list(_clinic uuid)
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
      'id', p.id, 'title', p.title, 'category', p.category, 'content', p.content,
      'updated_at', p.updated_at) ORDER BY p.category, p.title)
    FROM public.clinic_protocols p WHERE p.clinic_id = _clinic
  ), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.clinic_protocols_upsert(
  _clinic uuid, _id uuid, _title text, _category text, _content text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF NOT public._is_clinic_staff(_clinic) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  IF _id IS NOT NULL THEN
    UPDATE public.clinic_protocols
      SET title = left(trim(_title), 160),
          category = coalesce(nullif(_category, ''), category),
          content = left(trim(_content), 20000),
          updated_at = now()
      WHERE id = _id AND clinic_id = _clinic
      RETURNING id INTO v_id;
    IF v_id IS NULL THEN
      RAISE EXCEPTION 'not_found';
    END IF;
    RETURN v_id;
  END IF;
  INSERT INTO public.clinic_protocols (clinic_id, title, category, content, created_by)
  VALUES (_clinic, left(trim(_title), 160), coalesce(nullif(_category, ''), 'protocolo_clinico'), left(trim(_content), 20000), auth.uid())
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

-- Remove só um protocolo, por pedido explícito da equipe da clínica no painel.
CREATE OR REPLACE FUNCTION public.clinic_protocols_delete(_clinic uuid, _id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public._is_clinic_staff(_clinic) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  DELETE FROM public.clinic_protocols WHERE id = _id AND clinic_id = _clinic;
  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.clinic_protocols_list(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.clinic_protocols_upsert(uuid, uuid, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.clinic_protocols_delete(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clinic_protocols_list(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.clinic_protocols_upsert(uuid, uuid, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.clinic_protocols_delete(uuid, uuid) TO authenticated;
