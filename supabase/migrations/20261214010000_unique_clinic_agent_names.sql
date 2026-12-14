-- Nome único automático para a agente de cada nova clínica parceira (14/12/2026)
-- - 1Cor (1cor-umcor-barueri-alphaville): "Clara" (exibida como "Enfª Clara")
-- - Cada nova clínica recebe automaticamente um nome próprio exclusivo da lista, nunca repetindo
--   nomes já usados por outra clínica e preservando "Brisa" exclusivamente para a Planta y Raiz.

CREATE OR REPLACE FUNCTION public.pick_unique_clinic_agent_name()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pool text[] := ARRAY[
    'Clara', 'Helena', 'Sofia', 'Laura', 'Marina', 'Beatriz', 'Camila', 'Lívia',
    'Julia', 'Fernanda', 'Isabela', 'Alice', 'Luiza', 'Carolina', 'Amanda', 'Gabriela',
    'Larissa', 'Mariana', 'Natália', 'Letícia', 'Bianca', 'Rafaela', 'Renata', 'Patrícia',
    'Vanessa', 'Juliana', 'Aline', 'Tatiana', 'Vitória', 'Cecília', 'Lorena', 'Manuela',
    'Valentina', 'Maitê', 'Elisa', 'Olívia', 'Esther', 'Melissa', 'Aurora', 'Estela',
    'Yasmin', 'Nicole', 'Milena', 'Catarina', 'Diana', 'Rebeca', 'Raquel', 'Flávia'
  ];
  v_name text;
  v_used text[];
  v_seq integer;
BEGIN
  SELECT coalesce(array_agg(DISTINCT lower(trim(n))), ARRAY[]::text[])
    INTO v_used
    FROM (
      SELECT nullif(trim(page->>'agent_name'), '') AS n FROM public.partner_clinics
      UNION ALL
      SELECT nullif(trim(agent_name), '') AS n FROM public.clinic_ai_agents
    ) t
   WHERE n IS NOT NULL;

  FOREACH v_name IN ARRAY v_pool LOOP
    IF NOT (lower(v_name) = ANY(v_used)) THEN
      RETURN v_name;
    END IF;
  END LOOP;

  -- Caso todas as 48 opções estejam em uso, gera variante numerada única
  SELECT count(*) + 1 INTO v_seq FROM public.partner_clinics;
  RETURN 'Clara ' || v_seq::text;
END;
$$;

-- 1. Garante "Clara" na 1Cor
UPDATE public.partner_clinics
   SET page = jsonb_set(coalesce(page, '{}'::jsonb), '{agent_name}', '"Clara"'::jsonb, true)
 WHERE slug = '1cor-umcor-barueri-alphaville';

-- 2. Atribui nome único a qualquer outra clínica já cadastrada sem agent_name
DO $$
DECLARE
  r record;
  v_name text;
BEGIN
  FOR r IN
    SELECT id FROM public.partner_clinics
     WHERE nullif(trim(coalesce(page->>'agent_name', '')), '') IS NULL
     ORDER BY created_at ASC
  LOOP
    v_name := public.pick_unique_clinic_agent_name();
    UPDATE public.partner_clinics
       SET page = jsonb_set(coalesce(page, '{}'::jsonb), '{agent_name}', to_jsonb(v_name), true)
     WHERE id = r.id;
  END LOOP;
END;
$$;

-- 3. Trigger: toda nova clínica cadastrada em partner_clinics ganha automaticamente um nome exclusivo
CREATE OR REPLACE FUNCTION public.trg_fn_partner_clinics_agent_name()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing text := nullif(trim(coalesce(NEW.page->>'agent_name', '')), '');
  v_name text;
BEGIN
  IF v_existing IS NULL OR lower(v_existing) IN ('brisa', 'assistente') THEN
    v_name := public.pick_unique_clinic_agent_name();
    NEW.page := jsonb_set(coalesce(NEW.page, '{}'::jsonb), '{agent_name}', to_jsonb(v_name), true);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_partner_clinics_assign_agent_name ON public.partner_clinics;
CREATE TRIGGER trg_partner_clinics_assign_agent_name
  BEFORE INSERT ON public.partner_clinics
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_fn_partner_clinics_agent_name();

-- 4. Trigger: ao criar registro em clinic_ai_agents sem nome próprio, herda o nome exclusivo da clínica
CREATE OR REPLACE FUNCTION public.trg_fn_clinic_ai_agents_default_name()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clinic_name text;
BEGIN
  IF nullif(trim(coalesce(NEW.agent_name, '')), '') IS NULL
     OR lower(trim(NEW.agent_name)) IN ('assistente', 'brisa') THEN
    SELECT nullif(trim(page->>'agent_name'), '')
      INTO v_clinic_name
      FROM public.partner_clinics
     WHERE id = NEW.clinic_id;

    NEW.agent_name := coalesce(v_clinic_name, public.pick_unique_clinic_agent_name());
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_clinic_ai_agents_default_name ON public.clinic_ai_agents;
CREATE TRIGGER trg_clinic_ai_agents_default_name
  BEFORE INSERT ON public.clinic_ai_agents
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_fn_clinic_ai_agents_default_name();
