-- 02/12/2026 — somente aditiva.
-- 1) Origem do cadastro (UTM) no perfil, para saber qual rede traz cada paciente/médico.
-- 2) handle_new_user passa a copiar também CPF, data de nascimento e UTM enviados na criação
--    da conta (funciona mesmo sem sessão, pré-requisito do e-mail de confirmação) e apaga CPF
--    e data de nascimento dos metadados da conta, para não circularem no token de login.
-- 3) Contagem diária de amostras recusadas nos exames digitais (sem dados pessoais).

alter table public.profiles add column if not exists utm_source text;
alter table public.profiles add column if not exists utm_medium text;
alter table public.profiles add column if not exists utm_campaign text;

create or replace function public.pyr_clean_utm(v text)
returns text
language sql
immutable
set search_path = public
as $$
  select nullif(left(lower(regexp_replace(coalesce(v, ''), '[^a-zA-Z0-9_-]', '', 'g')), 64), '')
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
DECLARE
  meta jsonb := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
  v_role text := COALESCE(meta->>'role', meta->>'signup_role', 'paciente');
  v_user_type text := CASE
    WHEN v_role IN ('medico','profissional','cuidador','doctor') THEN 'doctor'
    WHEN v_role IN ('farmacia','lojista','pharmacy') THEN 'pharmacy'
    WHEN v_role IN ('produtor','producer') THEN 'producer'
    ELSE 'patient'
  END;
  v_dob date := CASE WHEN (meta->>'date_of_birth') ~ '^\d{4}-\d{2}-\d{2}$'
                     THEN (meta->>'date_of_birth')::date END;
BEGIN
  INSERT INTO public.profiles (id, full_name, phone, country, signup_role, user_type,
                               cpf, date_of_birth, utm_source, utm_medium, utm_campaign)
  VALUES (
    NEW.id,
    COALESCE(meta->>'full_name', ''),
    NULLIF(meta->>'phone', ''),
    NULLIF(meta->>'country', ''),
    v_role,
    v_user_type,
    NULLIF(left(meta->>'cpf', 32), ''),
    v_dob,
    public.pyr_clean_utm(meta->>'utm_source'),
    public.pyr_clean_utm(meta->>'utm_medium'),
    public.pyr_clean_utm(meta->>'utm_campaign')
  )
  ON CONFLICT (id) DO UPDATE SET
    full_name     = COALESCE(NULLIF(EXCLUDED.full_name, ''), public.profiles.full_name),
    phone         = COALESCE(EXCLUDED.phone, public.profiles.phone),
    country       = COALESCE(EXCLUDED.country, public.profiles.country),
    signup_role   = COALESCE(EXCLUDED.signup_role, public.profiles.signup_role),
    user_type     = COALESCE(EXCLUDED.user_type, public.profiles.user_type),
    cpf           = COALESCE(public.profiles.cpf, EXCLUDED.cpf),
    date_of_birth = COALESCE(public.profiles.date_of_birth, EXCLUDED.date_of_birth),
    utm_source    = COALESCE(public.profiles.utm_source, EXCLUDED.utm_source),
    utm_medium    = COALESCE(public.profiles.utm_medium, EXCLUDED.utm_medium),
    utm_campaign  = COALESCE(public.profiles.utm_campaign, EXCLUDED.utm_campaign);

  -- CPF e data de nascimento ficam só no perfil (protegido por RLS), não no token de login.
  IF meta ? 'cpf' OR meta ? 'date_of_birth' THEN
    UPDATE auth.users
       SET raw_user_meta_data = raw_user_meta_data - 'cpf' - 'date_of_birth'
     WHERE id = NEW.id;
  END IF;

  RETURN NEW;
END;
$$;

-- Exames digitais: quantas análises por dia e quantas recusadas por amostra insuficiente.
create table if not exists public.exam_triage_daily (
  day date not null default ((now() at time zone 'America/Sao_Paulo')::date),
  exam text not null,
  total integer not null default 0,
  insufficient integer not null default 0,
  primary key (day, exam)
);
alter table public.exam_triage_daily enable row level security;

drop policy if exists exam_triage_daily_admin_read on public.exam_triage_daily;
create policy exam_triage_daily_admin_read on public.exam_triage_daily
  for select to authenticated using (public.has_role(auth.uid(), 'admin'::public.app_role));

create or replace function public.record_exam_triage(p_exam text, p_insufficient boolean)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.exam_triage_daily (day, exam, total, insufficient)
  values ((now() at time zone 'America/Sao_Paulo')::date, left(p_exam, 64), 1, case when p_insufficient then 1 else 0 end)
  on conflict (day, exam) do update
    set total = public.exam_triage_daily.total + 1,
        insufficient = public.exam_triage_daily.insufficient + excluded.insufficient;
$$;
revoke all on function public.record_exam_triage(text, boolean) from public, anon, authenticated;
grant execute on function public.record_exam_triage(text, boolean) to service_role;

-- O serviço de login regrava os metadados logo após criar a conta; esta limpeza roda em
-- toda atualização da conta para CPF e data de nascimento não voltarem aos metadados.
create or replace function public.pyr_strip_sensitive_user_meta()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
BEGIN
  NEW.raw_user_meta_data := NEW.raw_user_meta_data - 'cpf' - 'date_of_birth';
  RETURN NEW;
END;
$$;

drop trigger if exists pyr_strip_sensitive_user_meta on auth.users;
create trigger pyr_strip_sensitive_user_meta
  before update on auth.users
  for each row
  when (NEW.raw_user_meta_data ? 'cpf' OR NEW.raw_user_meta_data ? 'date_of_birth')
  execute function public.pyr_strip_sensitive_user_meta();
