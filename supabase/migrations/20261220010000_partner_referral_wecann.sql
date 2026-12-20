-- Atribuição de parceiros (Wecann). Somente acréscimos: nenhuma exclusão,
-- nenhuma alteração de coluna existente, nenhuma função existente substituída.
-- Tudo em uma transação: se a trava inicial falhar, nada é criado.

BEGIN;

-- Trava: para tudo se has_role(uuid, app_role) não existir ou se alguma das
-- três funções novas já existir (CREATE FUNCTION abaixo também falharia).
DO $$
BEGIN
  IF to_regprocedure('public.has_role(uuid, public.app_role)') IS NULL THEN
    RAISE EXCEPTION 'has_role(uuid, app_role) não encontrada: migração cancelada';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN ('track_partner_referral_click',
                        'get_partner_referral_stats',
                        'get_admin_partner_referral_stats')
  ) THEN
    RAISE EXCEPTION 'Já existe função com nome de parceiro: migração cancelada para não substituir';
  END IF;
END;
$$;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS partner_referral_code text;

ALTER TABLE public.doctors
  ADD COLUMN IF NOT EXISTS partner_referral_code text;

CREATE TABLE IF NOT EXISTS public.partner_referral_partners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  partner_type text NOT NULL DEFAULT 'empresa',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.partner_referral_clicks (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  partner_code text NOT NULL,
  audience text NOT NULL CHECK (audience IN ('medico', 'paciente')),
  clicked_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.partner_referral_members (
  partner_id uuid NOT NULL REFERENCES public.partner_referral_partners(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'viewer',
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (partner_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_profiles_partner_referral_code
  ON public.profiles(partner_referral_code)
  WHERE partner_referral_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_doctors_partner_referral_code
  ON public.doctors(partner_referral_code)
  WHERE partner_referral_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_partner_referral_clicks_code_date
  ON public.partner_referral_clicks(partner_code, clicked_at DESC);

INSERT INTO public.partner_referral_partners (code, name, partner_type)
VALUES ('WECANN', 'Wecann Academy', 'empresa')
ON CONFLICT (code) DO NOTHING;

ALTER TABLE public.partner_referral_partners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.partner_referral_clicks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.partner_referral_members ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.partner_referral_partners FROM anon, authenticated;
REVOKE ALL ON public.partner_referral_clicks FROM anon, authenticated;
REVOKE ALL ON public.partner_referral_members FROM anon, authenticated;

CREATE FUNCTION public.track_partner_referral_click(
  p_code text,
  p_audience text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_code text := upper(btrim(coalesce(p_code, '')));
BEGIN
  IF v_code = '' OR p_audience NOT IN ('medico', 'paciente') THEN
    RETURN false;
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.partner_referral_partners
    WHERE code = v_code AND active
  ) THEN
    RETURN false;
  END IF;
  INSERT INTO public.partner_referral_clicks(partner_code, audience)
  VALUES (v_code, p_audience);
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.track_partner_referral_click(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.track_partner_referral_click(text, text) TO anon, authenticated;

-- Só totais, nunca dados pessoais. Acesso: administrador ou membro do parceiro.
CREATE FUNCTION public.get_partner_referral_stats(
  p_code text,
  p_month text DEFAULT to_char(now() AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM')
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_partner_id uuid;
  v_month_start timestamptz;
  v_month_end timestamptz;
BEGIN
  SELECT id INTO v_partner_id
  FROM public.partner_referral_partners
  WHERE code = v_code AND active;

  IF v_partner_id IS NULL THEN
    RETURN jsonb_build_object('error', 'partner_not_found');
  END IF;

  IF auth.uid() IS NULL OR NOT (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    OR EXISTS (
      SELECT 1
      FROM public.partner_referral_members m
      WHERE m.partner_id = v_partner_id AND m.user_id = auth.uid()
    )
  ) THEN
    RETURN jsonb_build_object('error', 'forbidden');
  END IF;

  IF p_month !~ '^\d{4}-(0[1-9]|1[0-2])$' THEN
    RETURN jsonb_build_object('error', 'invalid_month');
  END IF;

  -- Mês no fuso de Brasília.
  v_month_start := (p_month || '-01')::timestamp AT TIME ZONE 'America/Sao_Paulo';
  v_month_end := ((p_month || '-01')::timestamp + interval '1 month') AT TIME ZONE 'America/Sao_Paulo';

  RETURN jsonb_build_object(
    'partner', v_code,
    'month', p_month,
    'clicks', jsonb_build_object(
      'total', (SELECT count(*) FROM public.partner_referral_clicks c
                WHERE c.partner_code = v_code AND c.clicked_at >= v_month_start AND c.clicked_at < v_month_end),
      'medicos', (SELECT count(*) FROM public.partner_referral_clicks c
                  WHERE c.partner_code = v_code AND c.audience = 'medico' AND c.clicked_at >= v_month_start AND c.clicked_at < v_month_end),
      'pacientes', (SELECT count(*) FROM public.partner_referral_clicks c
                    WHERE c.partner_code = v_code AND c.audience = 'paciente' AND c.clicked_at >= v_month_start AND c.clicked_at < v_month_end)
    ),
    'doctor_signups', (SELECT count(*) FROM public.doctors d
                       WHERE d.partner_referral_code = v_code
                         AND d.created_at >= v_month_start AND d.created_at < v_month_end),
    -- Aprovação manual do administrador (mesmo critério do painel admin), não is_verified.
    'approved_doctors', (SELECT count(*) FROM public.doctors d
                         WHERE d.partner_referral_code = v_code
                           AND d.is_approved_by_admin = true
                           AND d.suspended_at IS NULL
                           AND d.created_at >= v_month_start AND d.created_at < v_month_end),
    -- Só pacientes: exclui médicos, farmácias/lojistas e administradores.
    'patient_signups', (SELECT count(*) FROM public.profiles p
                        WHERE p.partner_referral_code = v_code
                          AND p.created_at >= v_month_start AND p.created_at < v_month_end
                          AND coalesce(p.user_type, 'patient') IN ('patient', 'paciente')
                          AND NOT EXISTS (SELECT 1 FROM public.doctors d WHERE d.user_id = p.id)
                          AND NOT EXISTS (SELECT 1 FROM public.vendors v WHERE v.user_id = p.id)
                          AND NOT EXISTS (SELECT 1 FROM public.user_roles r
                                          WHERE r.user_id = p.id AND r.role = 'admin'::public.app_role)),
    -- Orientações Técnicas pagas: pedidos do Mercado Pago aprovados pelo webhook.
    'orientation_payments', (
      SELECT count(*)
      FROM public.orientacao_tecnica_orders o
      JOIN public.profiles p ON p.id = o.user_id
      WHERE p.partner_referral_code = v_code
        AND o.status = 'approved'
        AND o.paid_at IS NOT NULL
        AND coalesce(o.is_test, false) = false
        AND o.paid_at >= v_month_start AND o.paid_at < v_month_end
    ),
    'consultation_payments', (
      SELECT count(*)
      FROM public.appointments a
      JOIN public.profiles p ON p.id = a.patient_id
      WHERE p.partner_referral_code = v_code
        AND a.payment_status = 'paid'
        AND coalesce(a.type, '') <> 'orientacao_tecnica'
        AND a.created_at >= v_month_start AND a.created_at < v_month_end
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_partner_referral_stats(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_partner_referral_stats(text, text) TO authenticated;

CREATE FUNCTION public.get_admin_partner_referral_stats(
  p_month text DEFAULT to_char(now() AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM')
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_result jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RETURN jsonb_build_object('error', 'forbidden');
  END IF;

  SELECT jsonb_agg(jsonb_build_object(
           'code', partner.code,
           'name', partner.name,
           'partner_type', partner.partner_type,
           'stats', public.get_partner_referral_stats(partner.code, p_month)
         ) ORDER BY partner.code)
  INTO v_result
  FROM public.partner_referral_partners partner
  WHERE partner.active;

  RETURN coalesce(v_result, '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_partner_referral_stats(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_admin_partner_referral_stats(text) TO authenticated;

COMMIT;
