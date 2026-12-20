-- Educação continuada: cartões de cursos de parceiros na página /educacao-continuada.
-- Reaproveita partner_referral_partners e partner_referral_clicks (migração da Wecann).
-- Somente acréscimos: colunas novas, funções novas e parceiros novos inativos.
-- Única mudança de regra existente: a checagem de partner_referral_clicks.audience passa a
-- aceitar também 'educacao' (a lista só cresce; nenhuma linha é alterada ou apagada).
-- Tudo em uma transação: se a trava inicial falhar, nada é criado.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.partner_referral_partners') IS NULL
     OR to_regclass('public.partner_referral_clicks') IS NULL THEN
    RAISE EXCEPTION 'Aplique antes a migração da Wecann (20261220010000): tabelas de parceiros não encontradas';
  END IF;
  IF to_regprocedure('public.has_role(uuid, public.app_role)') IS NULL THEN
    RAISE EXCEPTION 'has_role(uuid, app_role) não encontrada: migração cancelada';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN ('get_education_partners',
                        'track_partner_education_click',
                        'admin_list_education_partners',
                        'admin_update_education_partner')
  ) THEN
    RAISE EXCEPTION 'Já existe função de educação continuada: migração cancelada para não substituir';
  END IF;
END;
$$;

-- 1. Colunas novas na tabela de parceiros.
ALTER TABLE public.partner_referral_partners
  ADD COLUMN IF NOT EXISTS course_name text,
  ADD COLUMN IF NOT EXISTS course_url text,
  ADD COLUMN IF NOT EXISTS logo_url text,
  ADD COLUMN IF NOT EXISTS course_workload text,
  ADD COLUMN IF NOT EXISTS is_free boolean,
  ADD COLUMN IF NOT EXISTS show_on_education_page boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS commission_note text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz;

-- 2. 'educacao' como novo tipo de clique (amplia a lista; não mexe em linhas).
DO $$
DECLARE
  v_name text;
  v_def text;
BEGIN
  SELECT c.conname, pg_get_constraintdef(c.oid) INTO v_name, v_def
  FROM pg_constraint c
  WHERE c.conrelid = 'public.partner_referral_clicks'::regclass
    AND c.contype = 'c'
    AND pg_get_constraintdef(c.oid) ILIKE '%audience%';

  -- Troca a regra antiga (medico, paciente) pela ampliada; nenhuma linha muda.
  IF v_name IS NOT NULL AND v_def NOT ILIKE '%educacao%' THEN
    EXECUTE format('ALTER TABLE public.partner_referral_clicks DROP CONSTRAINT %I', v_name);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
    WHERE c.conrelid = 'public.partner_referral_clicks'::regclass
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%educacao%'
  ) THEN
    ALTER TABLE public.partner_referral_clicks
      ADD CONSTRAINT partner_referral_clicks_audience_check
      CHECK (audience IN ('medico', 'paciente', 'educacao'));
  END IF;
END;
$$;

-- 3. Parceiros de educação, todos fora da página e sem link/logo até o proprietário informar.
--    WECANN já existe (ativo para o link de indicação) e não é alterado: só aparece na página
--    quando show_on_education_page for ligado pelo administrador.
INSERT INTO public.partner_referral_partners (code, name, partner_type, active, show_on_education_page)
VALUES
  ('WECANN',   'Wecann Academy', 'empresa',             false, false),
  ('CANNDOC',  'CANNDOC',        'instituicao_ensino',  false, false),
  ('FARMAUSA', 'FARMAUSA',       'instituicao_ensino',  false, false),
  ('HEMPMEDS', 'HEMPMEDS',       'instituicao_ensino',  false, false),
  ('SANAR',    'SANAR',          'instituicao_ensino',  false, false),
  ('AFYA',     'AFYA',           'instituicao_ensino',  false, false)
ON CONFLICT (code) DO NOTHING;

-- 4. Página pública: só parceiros ativos, ligados na página e com link do curso.
--    Devolve apenas dados do curso; nada de comissão nem de cliques.
CREATE FUNCTION public.get_education_partners()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'code', p.code,
           'name', p.name,
           'course_name', p.course_name,
           'course_url', p.course_url,
           'logo_url', p.logo_url,
           'course_workload', p.course_workload,
           'is_free', p.is_free
         ) ORDER BY p.name), '[]'::jsonb)
  FROM public.partner_referral_partners p
  WHERE p.active
    AND p.show_on_education_page
    AND p.course_url IS NOT NULL;
$$;

REVOKE ALL ON FUNCTION public.get_education_partners() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_education_partners() TO anon, authenticated;

-- 5. Clique no botão "Conhecer o curso" (sem dados pessoais).
CREATE FUNCTION public.track_partner_education_click(p_code text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_code text := upper(btrim(coalesce(p_code, '')));
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.partner_referral_partners
    WHERE code = v_code AND active AND show_on_education_page
  ) THEN
    RETURN false;
  END IF;
  INSERT INTO public.partner_referral_clicks(partner_code, audience)
  VALUES (v_code, 'educacao');
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.track_partner_education_click(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.track_partner_education_click(text) TO anon, authenticated;

-- 6. Administrador: lista de parceiros com cliques do mês na página de educação.
CREATE FUNCTION public.admin_list_education_partners(
  p_month text DEFAULT to_char(now() AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM')
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_start timestamptz;
  v_end timestamptz;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RETURN jsonb_build_object('error', 'forbidden');
  END IF;
  IF p_month !~ '^\d{4}-(0[1-9]|1[0-2])$' THEN
    RETURN jsonb_build_object('error', 'invalid_month');
  END IF;

  v_start := (p_month || '-01')::timestamp AT TIME ZONE 'America/Sao_Paulo';
  v_end := ((p_month || '-01')::timestamp + interval '1 month') AT TIME ZONE 'America/Sao_Paulo';

  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
             'code', p.code,
             'name', p.name,
             'partner_type', p.partner_type,
             'active', p.active,
             'show_on_education_page', p.show_on_education_page,
             'course_name', p.course_name,
             'course_url', p.course_url,
             'logo_url', p.logo_url,
             'course_workload', p.course_workload,
             'is_free', p.is_free,
             'commission_note', p.commission_note,
             'education_clicks', (SELECT count(*) FROM public.partner_referral_clicks c
                                  WHERE c.partner_code = p.code AND c.audience = 'educacao'
                                    AND c.clicked_at >= v_start AND c.clicked_at < v_end)
           ) ORDER BY p.code)
    FROM public.partner_referral_partners p
  ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_education_partners(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_list_education_partners(text) TO authenticated;

-- 7. Administrador: editar dados do curso e ligar/desligar na página.
--    Ligar na página exige link https do curso e também ativa o parceiro.
--    Desligar só tira da página (não desativa o link de indicação da Wecann).
CREATE FUNCTION public.admin_update_education_partner(
  p_code text,
  p_show boolean,
  p_name text,
  p_course_name text,
  p_course_url text,
  p_logo_url text,
  p_course_workload text,
  p_is_free boolean,
  p_commission_note text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_url text := nullif(btrim(coalesce(p_course_url, '')), '');
  v_logo text := nullif(btrim(coalesce(p_logo_url, '')), '');
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RETURN jsonb_build_object('error', 'forbidden');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.partner_referral_partners WHERE code = v_code) THEN
    RETURN jsonb_build_object('error', 'partner_not_found');
  END IF;
  IF v_url IS NOT NULL AND v_url !~* '^https://[^\s]+$' THEN
    RETURN jsonb_build_object('error', 'invalid_course_url');
  END IF;
  IF v_logo IS NOT NULL AND v_logo !~* '^https://[^\s]+$' THEN
    RETURN jsonb_build_object('error', 'invalid_logo_url');
  END IF;
  IF coalesce(p_show, false) AND v_url IS NULL THEN
    RETURN jsonb_build_object('error', 'course_url_required');
  END IF;

  UPDATE public.partner_referral_partners
  SET name = coalesce(nullif(btrim(coalesce(p_name, '')), ''), name),
      course_name = nullif(btrim(coalesce(p_course_name, '')), ''),
      course_url = v_url,
      logo_url = v_logo,
      course_workload = nullif(btrim(coalesce(p_course_workload, '')), ''),
      is_free = p_is_free,
      commission_note = nullif(btrim(coalesce(p_commission_note, '')), ''),
      show_on_education_page = coalesce(p_show, false),
      active = CASE WHEN coalesce(p_show, false) THEN true ELSE active END,
      updated_at = now()
  WHERE code = v_code;

  RETURN jsonb_build_object('ok', true, 'code', v_code);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_education_partner(text, boolean, text, text, text, text, text, boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_education_partner(text, boolean, text, text, text, text, text, boolean, text) TO authenticated;

COMMIT;
