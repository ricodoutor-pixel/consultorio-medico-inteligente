-- Rede presencial nacional: contratos B2B, KYC de clínicas e médicos, escala e divisão 60/20/20.
-- Depende de 20261211110000_clinic_ai_agents.sql. Não apaga dados.

-- 1. Clínicas: só aparece no mapa quem foi aprovado pelo administrador --------------------------------
alter table public.partner_clinics
  add column if not exists has_own_prescriber boolean not null default false,
  add column if not exists requested_weekly_days int not null default 1 check (requested_weekly_days between 1 and 5),
  add column if not exists kyc_status text not null default 'pending_kyc'
    check (kyc_status in ('pending_kyc', 'approved', 'rejected', 'suspended'));
update public.partner_clinics set kyc_status = 'approved'
 where slug = '1cor-umcor-barueri-alphaville' and kyc_status = 'pending_kyc';
alter table public.partner_clinics drop constraint if exists partner_clinics_active_needs_kyc;
alter table public.partner_clinics add constraint partner_clinics_active_needs_kyc
  check (status <> 'active' or kyc_status = 'approved');

drop policy if exists "Clinicas ativas sao publicas" on public.partner_clinics;
create policy "Clinicas ativas sao publicas" on public.partner_clinics
  for select to anon, authenticated using (status = 'active' and kyc_status = 'approved');

-- Observações e percentuais ficam na tabela privada (a de clínicas é pública).
alter table public.partner_clinic_contacts
  add column if not exists email text,
  add column if not exists split_doctor_pct numeric not null default 60,
  add column if not exists split_clinic_pct numeric not null default 20,
  add column if not exists split_platform_pct numeric not null default 20,
  add column if not exists kyc_notes text,
  add column if not exists kyc_reviewed_at timestamptz,
  add column if not exists kyc_reviewed_by uuid;
alter table public.partner_clinic_contacts drop constraint if exists partner_clinic_contacts_split_100;
alter table public.partner_clinic_contacts add constraint partner_clinic_contacts_split_100
  check (split_doctor_pct >= 0 and split_clinic_pct >= 0 and split_platform_pct >= 0
         and split_doctor_pct + split_clinic_pct + split_platform_pct = 100);

-- 2. Contratos e aceites ------------------------------------------------------------------------------
create table if not exists public.b2b_contracts (
  version text primary key,
  kind text not null check (kind in ('medico', 'clinica')),
  title text not null,
  body text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.b2b_contract_acceptances (
  id uuid primary key default gen_random_uuid(),
  contract_version text not null references public.b2b_contracts(version),
  kind text not null check (kind in ('medico', 'clinica')),
  clinic_id uuid references public.partner_clinics(id),
  user_id uuid references auth.users(id),
  signer_name text not null,
  signer_role text not null,
  snapshot text not null,
  snapshot_sha256 text not null,
  ip text,
  user_agent text,
  accepted_at timestamptz not null default now()
);

create table if not exists public.prescriber_in_person_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id),
  doctor_name text not null,
  crm_number text not null,
  crm_uf text not null check (crm_uf ~ '^[A-Z]{2}$'),
  email text not null,
  phone text not null,
  cities_states text[] not null default '{}',
  preferred_days_per_week int not null default 2 check (preferred_days_per_week between 1 and 5),
  availability_notes text,
  crm_document_path text,
  kyc_status text not null default 'pending_kyc' check (kyc_status in ('pending_kyc', 'approved', 'rejected')),
  kyc_notes text,
  kyc_reviewed_at timestamptz,
  kyc_reviewed_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (crm_number, crm_uf)
);

-- Escala: em quais dias da semana (1 = segunda ... 5 = sexta) o médico aprovado atende na clínica.
create table if not exists public.clinic_prescriber_schedule (
  clinic_id uuid primary key references public.partner_clinics(id) on delete cascade,
  application_id uuid not null references public.prescriber_in_person_applications(id),
  weekdays int[] not null check (weekdays <@ array[1,2,3,4,5] and cardinality(weekdays) between 1 and 5),
  updated_at timestamptz not null default now()
);

-- Divisão de cada consulta paga. Só registro: nenhum dinheiro sai sozinho.
create table if not exists public.clinic_booking_splits (
  booking_id uuid primary key references public.clinic_bookings(id),
  gross numeric not null,
  doctor_amount numeric not null,
  clinic_amount numeric not null,
  platform_amount numeric not null,
  status text not null default 'a_repassar' check (status in ('a_repassar', 'repassado', 'cancelado')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.b2b_contracts enable row level security;
alter table public.b2b_contract_acceptances enable row level security;
alter table public.prescriber_in_person_applications enable row level security;
alter table public.clinic_prescriber_schedule enable row level security;
alter table public.clinic_booking_splits enable row level security;
revoke all on public.b2b_contracts, public.b2b_contract_acceptances, public.prescriber_in_person_applications,
  public.clinic_prescriber_schedule, public.clinic_booking_splits from anon, authenticated;
grant select on public.b2b_contracts to anon, authenticated;
grant select on public.b2b_contract_acceptances, public.prescriber_in_person_applications,
  public.clinic_prescriber_schedule, public.clinic_booking_splits to authenticated;
grant update (status, updated_at) on public.clinic_booking_splits to authenticated;
grant all on public.b2b_contracts, public.b2b_contract_acceptances, public.prescriber_in_person_applications,
  public.clinic_prescriber_schedule, public.clinic_booking_splits to service_role;

drop policy if exists "Contratos vigentes sao publicos" on public.b2b_contracts;
create policy "Contratos vigentes sao publicos" on public.b2b_contracts for select to anon, authenticated using (active);
drop policy if exists "Signatario ou admin le aceite" on public.b2b_contract_acceptances;
create policy "Signatario ou admin le aceite" on public.b2b_contract_acceptances for select to authenticated
  using ((kind = 'medico' and user_id = auth.uid()) or public.has_role(auth.uid(), 'admin'::public.app_role));
drop policy if exists "Medico ou admin le candidatura" on public.prescriber_in_person_applications;
create policy "Medico ou admin le candidatura" on public.prescriber_in_person_applications for select to authenticated
  using (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'::public.app_role));
drop policy if exists "Admin le escala" on public.clinic_prescriber_schedule;
create policy "Admin le escala" on public.clinic_prescriber_schedule for select to authenticated
  using (public.has_role(auth.uid(), 'admin'::public.app_role));
drop policy if exists "Admin le repasses" on public.clinic_booking_splits;
create policy "Admin le repasses" on public.clinic_booking_splits for select to authenticated
  using (public.has_role(auth.uid(), 'admin'::public.app_role));
drop policy if exists "Admin atualiza repasses" on public.clinic_booking_splits;
create policy "Admin atualiza repasses" on public.clinic_booking_splits for update to authenticated
  using (public.has_role(auth.uid(), 'admin'::public.app_role))
  with check (public.has_role(auth.uid(), 'admin'::public.app_role));

-- Um aceite nunca é alterado nem apagado, nem pelo servidor.
create or replace function public.b2b_acceptance_is_final() returns trigger
language plpgsql set search_path to 'public' as $$
begin raise exception 'contract_acceptance_is_final'; end; $$;
drop trigger if exists b2b_acceptance_is_final on public.b2b_contract_acceptances;
create trigger b2b_acceptance_is_final before update or delete on public.b2b_contract_acceptances
  for each row execute function public.b2b_acceptance_is_final();

create or replace function public.b2b_sign(
  _version text, _kind text, _clinic uuid, _user uuid, _party text, _signer text, _role text
) returns void
language plpgsql security definer set search_path to 'public' as $$
declare
  v_body text;
  v_headers json := nullif(current_setting('request.headers', true), '')::json;
  v_snapshot text;
begin
  select c.title || E'\n\n' || c.body into v_body from public.b2b_contracts c
   where c.version = _version and c.kind = _kind and c.active;
  if v_body is null then raise exception 'contract_changed'; end if;
  v_snapshot := replace(v_body, '{{PARTE}}', _party)
    || E'\n\nACEITE ELETRÔNICO\nVersão: ' || _version || E'\nSignatário: ' || _signer || ' (' || _role || ')'
    || E'\nData: ' || to_char(now() at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI:SS') || ' (horário de Brasília)'
    || E'\nPela PLATAFORMA: proposta pré-assinada, com efeito após aprovação do cadastro pelo administrador.';
  insert into public.b2b_contract_acceptances
    (contract_version, kind, clinic_id, user_id, signer_name, signer_role, snapshot, snapshot_sha256, ip, user_agent)
  values (_version, _kind, _clinic, _user, _signer, _role, v_snapshot, encode(sha256(convert_to(v_snapshot, 'UTF8')), 'hex'),
    left(trim(split_part(coalesce(v_headers->>'x-forwarded-for', ''), ',', 1)), 64), left(v_headers->>'user-agent', 300));
end; $$;

create or replace function public.b2b_notify_admins(_title text, _message text) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  insert into public.notifications (user_id, title, message, type, action_url)
  select r.user_id, _title, _message, 'alert', '/admin/kyc-clinicas' from public.user_roles r where r.role = 'admin'::public.app_role;
exception when others then raise warning 'b2b_notify_admins: %', sqlstate;
end; $$;

-- 3. Portas de cadastro --------------------------------------------------------------------------------
create or replace function public.submit_clinic_application(_data jsonb, _version text, _accepted boolean) returns boolean
language plpgsql security definer set search_path to 'public' as $$
declare
  v_id uuid := gen_random_uuid();
  t jsonb := '{}';
  k text;
  v_cnpj text := regexp_replace(coalesce(_data->>'cnpj', ''), '\D', '', 'g');
  v_phone text := regexp_replace(coalesce(_data->>'whatsapp', ''), '\D', '', 'g');
  v_cep text := regexp_replace(coalesce(_data->>'zip_code', ''), '\D', '', 'g');
  v_days int;
  v_own boolean := coalesce((_data->>'has_own_prescriber')::boolean, false);
begin
  if _accepted is not true then raise exception 'contract_required'; end if;
  foreach k in array array['name', 'responsible', 'role', 'email', 'address', 'city', 'state', 'specialty'] loop
    t := t || jsonb_build_object(k, trim(regexp_replace(coalesce(_data->>k, ''), '[[:cntrl:]]', ' ', 'g')));
  end loop;
  v_days := case when coalesce(_data->>'weekly_days', '1') ~ '^[1-5]$' then coalesce(_data->>'weekly_days', '1')::int else 1 end;
  if length(t->>'name') not between 3 and 120 or length(t->>'responsible') not between 5 and 120
     or length(t->>'role') not between 2 and 60 or length(t->>'address') not between 8 and 240
     or length(t->>'city') not between 2 and 80 or length(t->>'specialty') not between 3 and 200
     or t->>'state' !~ '^[A-Z]{2}$' or t->>'email' !~ '^[^@\s]{1,64}@[^@\s]+\.[^@\s]{2,}$' or length(t->>'email') > 160
     or length(v_cnpj) <> 14 or length(v_cep) <> 8 or length(v_phone) not between 10 and 13 then
    raise exception 'invalid_input';
  end if;

  perform pg_advisory_xact_lock(hashtext('submit_partner_clinic'));
  -- CNPJ repetido responde igual, sem revelar que já existe.
  if exists (select 1 from public.partner_clinic_contacts where cnpj = v_cnpj) then return true; end if;
  if (select count(*) from public.partner_clinic_contacts where created_at > now() - interval '1 hour') >= 30 then
    raise exception 'rate_limited';
  end if;

  insert into public.partner_clinics (id, name, slug, specialty, address, city, state, zip_code, has_own_prescriber, requested_weekly_days)
  values (v_id, t->>'name', 'clinica-' || v_id::text, t->>'specialty', t->>'address', t->>'city', t->>'state',
    substr(v_cep, 1, 5) || '-' || substr(v_cep, 6), v_own, v_days);
  insert into public.partner_clinic_contacts (clinic_id, cnpj, responsible_name, whatsapp, email)
  values (v_id, v_cnpj, t->>'responsible', v_phone, lower(t->>'email'));
  perform public.b2b_sign(_version, 'clinica', v_id, auth.uid(),
    (t->>'name') || ', CNPJ ' || regexp_replace(v_cnpj, '^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$', '\1.\2.\3/\4-\5')
      || ', com endereço em ' || (t->>'address') || ', ' || (t->>'city') || '/' || (t->>'state')
      || ', representada por ' || (t->>'responsible') || ' (' || (t->>'role') || ')',
    t->>'responsible', t->>'role');
  perform public.b2b_notify_admins('Nova clínica para análise', 'Cadastro presencial em ' || (t->>'city') || '/' || (t->>'state') || '.');
  return true;
end; $$;

create or replace function public.submit_prescriber_application(_data jsonb, _version text, _accepted boolean) returns boolean
language plpgsql security definer set search_path to 'public' as $$
declare
  v_user uuid := auth.uid();
  v_name text := trim(regexp_replace(coalesce(_data->>'doctor_name', ''), '[[:cntrl:]]', ' ', 'g'));
  v_crm text := regexp_replace(coalesce(_data->>'crm_number', ''), '\D', '', 'g');
  v_uf text := coalesce(_data->>'crm_uf', '');
  v_phone text := regexp_replace(coalesce(_data->>'phone', ''), '\D', '', 'g');
  v_email text := lower(trim(coalesce(_data->>'email', '')));
  v_doc text := nullif(_data->>'crm_document_path', '');
  v_days int := case when coalesce(_data->>'days', '2') ~ '^[1-5]$' then coalesce(_data->>'days', '2')::int else 2 end;
  v_cities text[];
  v_status text;
begin
  if v_user is null then raise exception 'login_required'; end if;
  if _accepted is not true then raise exception 'contract_required'; end if;
  select array_agg(left(trim(x), 80)) into v_cities from (
    select x from jsonb_array_elements_text(case when jsonb_typeof(_data->'cities') = 'array' then _data->'cities' else '[]' end) x
     where trim(x) <> '' limit 20) s;
  if length(v_name) not between 5 and 120 or length(v_crm) not between 3 and 10 or v_uf !~ '^[A-Z]{2}$'
     or length(v_phone) not between 10 and 13 or v_email !~ '^[^@\s]{1,64}@[^@\s]+\.[^@\s]{2,}$' or v_cities is null then
    raise exception 'invalid_input';
  end if;
  -- O documento tem de estar na pasta do próprio médico.
  if v_doc is null or v_doc not like v_user::text || '/%' or v_doc like '%..%' then raise exception 'document_required'; end if;

  select kyc_status into v_status from public.prescriber_in_person_applications where user_id = v_user;
  if v_status in ('approved', 'rejected') then raise exception 'already_reviewed'; end if;
  insert into public.prescriber_in_person_applications
    (user_id, doctor_name, crm_number, crm_uf, email, phone, cities_states, preferred_days_per_week, availability_notes, crm_document_path)
  values (v_user, v_name, v_crm, v_uf, v_email, v_phone, v_cities, v_days, nullif(left(trim(coalesce(_data->>'notes', '')), 600), ''), v_doc)
  on conflict (user_id) do update set doctor_name = excluded.doctor_name, crm_number = excluded.crm_number, crm_uf = excluded.crm_uf,
    email = excluded.email, phone = excluded.phone, cities_states = excluded.cities_states,
    preferred_days_per_week = excluded.preferred_days_per_week, availability_notes = excluded.availability_notes,
    crm_document_path = excluded.crm_document_path, kyc_notes = null, updated_at = now();
  perform public.b2b_sign(_version, 'medico', null, v_user,
    v_name || ', médico(a), CRM-' || v_uf || ' ' || v_crm || ', e-mail ' || v_email, v_name, 'CRM-' || v_uf || ' ' || v_crm);
  perform public.b2b_notify_admins('Novo médico para o presencial', 'Pedido de habilitação, CRM-' || v_uf || '.');
  return true;
exception when unique_violation then raise exception 'crm_taken';
end; $$;

-- 4. Decisões do administrador -------------------------------------------------------------------------
create or replace function public.admin_review_clinic(
  _id uuid, _decision text, _notes text, _slug text default null, _lat double precision default null, _lng double precision default null
) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin'::public.app_role) then raise exception 'forbidden'; end if;
  if _decision not in ('approved', 'pending_kyc', 'rejected', 'suspended') then raise exception 'invalid_input'; end if;
  if _decision = 'approved' and not exists (select 1 from public.b2b_contract_acceptances a where a.clinic_id = _id)
     and not exists (select 1 from public.partner_clinics c where c.id = _id and c.slug = '1cor-umcor-barueri-alphaville') then
    raise exception 'contract_missing';
  end if;
  if _decision in ('pending_kyc', 'rejected', 'suspended') and length(trim(coalesce(_notes, ''))) < 5 then raise exception 'notes_required'; end if;
  update public.partner_clinics set
    kyc_status = _decision,
    status = case _decision when 'approved' then 'active' when 'pending_kyc' then 'pending_approval' else 'inactive' end,
    slug = case when _decision = 'approved' and slug like 'clinica-%' and _slug ~ '^[a-z0-9-]{3,60}$' then _slug else slug end,
    latitude = coalesce(latitude, _lat), longitude = coalesce(longitude, _lng)
   where id = _id;
  if not found then raise exception 'not_found'; end if;
  update public.partner_clinic_contacts set kyc_notes = nullif(trim(coalesce(_notes, '')), ''), kyc_reviewed_at = now(), kyc_reviewed_by = auth.uid()
   where clinic_id = _id;
end; $$;

create or replace function public.admin_review_prescriber(_id uuid, _decision text, _notes text) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin'::public.app_role) then raise exception 'forbidden'; end if;
  if _decision not in ('approved', 'pending_kyc', 'rejected') then raise exception 'invalid_input'; end if;
  if _decision <> 'approved' and length(trim(coalesce(_notes, ''))) < 5 then raise exception 'notes_required'; end if;
  update public.prescriber_in_person_applications set kyc_status = _decision, kyc_notes = nullif(trim(coalesce(_notes, '')), ''),
    kyc_reviewed_at = now(), kyc_reviewed_by = auth.uid(), updated_at = now() where id = _id;
  if not found then raise exception 'not_found'; end if;
  -- Perdeu a aprovação: sai da escala e da página da clínica (a cobrança da consulta para na hora).
  if _decision <> 'approved' then
    update public.partner_clinics c set doctor_name = null, doctor_crm = null, doctor_photo = null, doctor_areas = null
      from public.clinic_prescriber_schedule s where s.application_id = _id and s.clinic_id = c.id;
    delete from public.clinic_prescriber_schedule where application_id = _id;
  end if;
end; $$;

create or replace function public.admin_schedule_prescriber(_application uuid, _clinic uuid, _weekdays int[]) returns void
language plpgsql security definer set search_path to 'public' as $$
declare a public.prescriber_in_person_applications;
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin'::public.app_role) then raise exception 'forbidden'; end if;
  select * into a from public.prescriber_in_person_applications where id = _application and kyc_status = 'approved';
  if not found then raise exception 'not_approved'; end if;
  insert into public.clinic_prescriber_schedule (clinic_id, application_id, weekdays) values (_clinic, _application, _weekdays)
  on conflict (clinic_id) do update set application_id = excluded.application_id, weekdays = excluded.weekdays, updated_at = now();
  update public.partner_clinics set
    doctor_photo = case when doctor_name is not distinct from a.doctor_name then doctor_photo end,
    doctor_areas = case when doctor_name is not distinct from a.doctor_name then doctor_areas end,
    doctor_name = a.doctor_name, doctor_crm = 'CRM-' || a.crm_uf || ' ' || a.crm_number
   where id = _clinic;
end; $$;

-- 5. Horários: consulta só nos dias da escala, quando houver escala -------------------------------------
create or replace function public.clinic_available_slots(_slug text, _service_id text)
returns setof timestamptz
language sql stable security definer set search_path to 'public' as $$
  select t.ts
    from public.partner_clinics c
    cross join lateral jsonb_array_elements(c.services) s
    cross join lateral generate_series(1, 45) n
    cross join lateral (select (now() at time zone 'America/Sao_Paulo')::date + n as d) days
    cross join lateral unnest(c.slot_hours) h
    cross join lateral (select (days.d + make_time(h, 0, 0)) at time zone 'America/Sao_Paulo' as ts) t
   where c.slug = _slug
     and c.status = 'active'
     and s->>'id' = _service_id
     and s->>'kind' in ('consulta', 'exame')
     and (s->>'price')::numeric > 0
     and extract(isodow from days.d) < 6
     and (c.closed_from is null or c.closed_until is null or days.d not between c.closed_from and c.closed_until)
     and days.d >= coalesce(nullif(s->>'from', '')::date, days.d)
     and (s->>'kind' <> 'consulta' or not exists (select 1 from public.clinic_prescriber_schedule p where p.clinic_id = c.id)
          or exists (select 1 from public.clinic_prescriber_schedule p where p.clinic_id = c.id and extract(isodow from days.d)::int = any(p.weekdays)))
     and not exists (select 1 from public.clinic_blocks k where k.clinic_id = c.id and k.starts_at = t.ts)
     and not exists (
       select 1 from public.clinic_bookings b
        where b.clinic_id = c.id and b.kind = s->>'kind' and b.scheduled_at = t.ts
          and (b.status in ('reserved', 'paid', 'done')
               or (b.status = 'pending_payment' and b.created_at > now() - interval '40 minutes')))
   order by t.ts;
$$;

-- 6. Divisão 60/20/20 ------------------------------------------------------------------------------------
create or replace function public.clinic_booking_split() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare d numeric; c numeric;
begin
  if new.kind <> 'consulta' then return null; end if;
  if new.status in ('refunded', 'cancelled') then
    update public.clinic_booking_splits set status = 'cancelado', updated_at = now() where booking_id = new.id and status = 'a_repassar';
  elsif new.paid_at is not null and new.status in ('paid', 'done')
    and not exists (select 1 from public.partner_clinics p where p.id = new.clinic_id and p.has_own_prescriber) then
    select k.split_doctor_pct, k.split_clinic_pct into d, c from public.partner_clinic_contacts k where k.clinic_id = new.clinic_id;
    d := round(new.amount * coalesce(d, 60) / 100, 2);
    c := round(new.amount * coalesce(c, 20) / 100, 2);
    insert into public.clinic_booking_splits (booking_id, gross, doctor_amount, clinic_amount, platform_amount)
    values (new.id, new.amount, d, c, new.amount - d - c) on conflict (booking_id) do nothing;
  end if;
  return null;
exception when others then
  raise warning 'clinic_booking_split: %', sqlstate; -- nunca impede a confirmação do pagamento
  return null;
end; $$;
drop trigger if exists clinic_booking_split on public.clinic_bookings;
create trigger clinic_booking_split after insert or update of status on public.clinic_bookings
  for each row execute function public.clinic_booking_split();

-- 7. Permissões --------------------------------------------------------------------------------------------
revoke all on function public.b2b_sign(text, text, uuid, uuid, text, text, text), public.b2b_notify_admins(text, text),
  public.clinic_booking_split(), public.b2b_acceptance_is_final() from public, anon, authenticated;
revoke all on function public.submit_clinic_application(jsonb, text, boolean) from public;
revoke all on function public.submit_prescriber_application(jsonb, text, boolean),
  public.admin_review_clinic(uuid, text, text, text, double precision, double precision),
  public.admin_review_prescriber(uuid, text, text), public.admin_schedule_prescriber(uuid, uuid, int[]) from public, anon;
grant execute on function public.submit_clinic_application(jsonb, text, boolean) to anon, authenticated;
grant execute on function public.submit_prescriber_application(jsonb, text, boolean),
  public.admin_review_clinic(uuid, text, text, text, double precision, double precision),
  public.admin_review_prescriber(uuid, text, text), public.admin_schedule_prescriber(uuid, uuid, int[]) to authenticated;

-- 8. Textos dos contratos (uma versão publicada nunca muda: alteração = versão nova) -----------------------
insert into public.b2b_contracts (version, kind, title, body) values
('B2B-PRESENCIAL-MEDICO-V1', 'medico', 'CONTRATO DE PRESTAÇÃO DE SERVIÇOS MÉDICOS PRESENCIAIS SOB DEMANDA', $contrato$CONTRATANTE: PLANTA Y RAÍZ LTDA, CNPJ 30.740.319/0001-14, doravante PLATAFORMA.
CONTRATADO(A): {{PARTE}}, por si ou por pessoa jurídica de sua titularidade, doravante MÉDICO(A).

1. OBJETO
1.1. O(A) MÉDICO(A) prestará consultas presenciais, com autonomia técnica, em clínicas parceiras da PLATAFORMA. A PLATAFORMA fornece tecnologia, divulgação, agendamento, cobrança e coordenação da agenda, e não exerce medicina.

2. HABILITAÇÃO
2.1. O(A) MÉDICO(A) declara ter CRM ativo e regular, inclusive inscrição no CRM do estado em que for atender, e não estar impedido(a) de exercer a profissão.
2.2. Título de especialista só será divulgado com RQE informado.
2.3. Este contrato só produz efeitos após a conferência dos documentos e a aprovação do cadastro pelo administrador da PLATAFORMA.
2.4. Mudança ou suspensão do CRM deve ser comunicada em até 24 horas e suspende a escala imediatamente.

3. ESCALA E AGENDA MÍNIMA
3.1. O atendimento ocorre, em regra, 1 ou 2 dias por semana, em cidades e horários combinados por escrito, inclusive por e-mail ou WhatsApp.
3.2. O deslocamento só é confirmado quando a agenda mínima combinada para aquele dia estiver formada. Sem agenda mínima, a data é remarcada e nada é devido entre as partes.
3.3. Ausência deve ser avisada com antecedência de 48 horas, salvo emergência. Os pacientes serão remarcados ou reembolsados.
3.4. Despesas de deslocamento são do(a) MÉDICO(A), salvo combinação escrita diferente.

4. AUTONOMIA E ÉTICA MÉDICA
4.1. O diagnóstico, a conduta e a decisão de prescrever ou não são exclusivos do(a) MÉDICO(A). Não existe meta, cota, bônus ou pagamento ligado a prescrição, exame, produto ou encaminhamento.
4.2. O(A) MÉDICO(A) não indicará farmácia, marca ou fornecedor em troca de vantagem, e o paciente compra onde quiser.
4.3. A prescrição de produtos à base de cannabis observará as normas do CFM e da ANVISA, com termo de consentimento do paciente quando exigido.
4.4. É vedado prometer resultado ou garantir receita.

5. DIVISÃO DOS VALORES
5.1. O valor de cada consulta presencial sob demanda, paga e confirmada pelo sistema, será dividido assim: 60% para o(a) MÉDICO(A), pelo ato médico; 20% para a clínica, pela sala, recepção e estrutura; 20% para a PLATAFORMA, pela tecnologia, agendamento e coordenação.
5.2. As parcelas remuneram serviços efetivamente prestados por cada parte e não constituem pagamento por indicação ou encaminhamento de paciente.
5.3. O repasse é devido após a consulta realizada e será pago até o 10º dia útil do mês seguinte, por Pix, mediante documento fiscal quando exigido.
5.4. Consulta reembolsada, contestada ou não realizada não gera repasse. Valor já pago será compensado no repasse seguinte.
5.5. Nenhuma outra taxa da PLATAFORMA incide sobre a consulta presencial sob demanda.
5.6. Cada parte recolhe os próprios tributos.

6. PRONTUÁRIO, SIGILO E DADOS PESSOAIS
6.1. O(A) MÉDICO(A) registrará o atendimento em prontuário e manterá o sigilo profissional.
6.2. As partes cumprirão a Lei 13.709/2018 (LGPD), usarão os dados só para o atendimento e comunicarão incidentes em até 48 horas.
6.3. É vedado enviar dados de saúde por mensagens automáticas.

7. RESPONSABILIDADE
7.1. O(A) MÉDICO(A) responde pelo ato médico. A clínica responde pela estrutura e pela regularidade sanitária. A PLATAFORMA responde pelo funcionamento de seus sistemas e pela cobrança.

8. DIVULGAÇÃO
8.1. O(A) MÉDICO(A) autoriza o uso de nome, CRM, foto e áreas de atuação nas páginas da rede presencial, conforme a Resolução CFM 2.336/2023, e pode pedir a retirada a qualquer momento.

9. SEM VÍNCULO E SEM EXCLUSIVIDADE
9.1. Não há vínculo de emprego, subordinação, sociedade ou exclusividade entre as partes.

10. VIGÊNCIA E ENCERRAMENTO
10.1. O prazo é de 12 meses a partir da aprovação, renovado por períodos iguais.
10.2. Qualquer parte pode encerrar com aviso de 30 dias, respeitados os pacientes já agendados e os repasses devidos. Infração ética, perda do CRM ou fraude permite encerramento imediato.

11. ASSINATURA ELETRÔNICA E FORO
11.1. As partes aceitam a assinatura eletrônica por registro de aceite, com nome, data, hora, versão, endereço IP e código de integridade, nos termos da MP 2.200-2/2001 (art. 10, § 2º) e da Lei 14.063/2020.
11.2. Fica eleito o foro da comarca da sede da PLATAFORMA, ressalvada a competência legal obrigatória.$contrato$),
('B2B-PRESENCIAL-CLINICA-V1', 'clinica', 'CONTRATO DE PARCERIA COM CLÍNICA PARA ATENDIMENTO PRESENCIAL SOB DEMANDA', $contrato$CONTRATANTE: PLANTA Y RAÍZ LTDA, CNPJ 30.740.319/0001-14, doravante PLATAFORMA.
CONTRATADA: {{PARTE}}, doravante CLÍNICA.

1. OBJETO
1.1. A CLÍNICA integrará a rede presencial da PLATAFORMA, com página própria e ponto no mapa, e oferecerá espaço e recepção para consultas agendadas pela PLATAFORMA. A PLATAFORMA fornece tecnologia, agendamento, cobrança e coordenação, e não exerce medicina.

2. HABILITAÇÃO
2.1. A CLÍNICA declara ter CNPJ ativo, alvarás e licença sanitária válidos, registro no CRM, quando exigido, e responsável técnico médico.
2.2. Este contrato só produz efeitos, e a CLÍNICA só aparece no mapa, após a conferência dos documentos e a aprovação do cadastro pelo administrador da PLATAFORMA.
2.3. Perda ou vencimento de licença deve ser comunicado em até 24 horas e suspende o atendimento.

3. MÉDICO PRESCRITOR SOB DEMANDA
3.1. Se a CLÍNICA não tiver médico prescritor próprio, a PLATAFORMA poderá indicar médico habilitado, em regra 1 ou 2 dias por semana, conforme a agenda formada.
3.2. O envio do médico depende de agenda mínima combinada por escrito, inclusive por e-mail ou WhatsApp, e não é garantido. Sem agenda mínima, a data é remarcada ou os pacientes são reembolsados.
3.3. Se a CLÍNICA tiver médico próprio, ele também precisa ser aprovado pela PLATAFORMA. A divisão de valores, nesse caso, será definida em termo complementar.

4. ESTRUTURA E ATENDIMENTO
4.1. A CLÍNICA oferecerá consultório adequado, privacidade, recepção, limpeza e acessibilidade, e manterá a agenda atualizada no painel.
4.2. Horário já pago pelo paciente deve ser respeitado. Impedimento deve ser avisado com 48 horas de antecedência, salvo emergência.

5. DIVISÃO DOS VALORES
5.1. O valor de cada consulta presencial sob demanda, paga e confirmada pelo sistema, será dividido assim: 60% para o médico, pelo ato médico; 20% para a CLÍNICA, pela sala, recepção e estrutura; 20% para a PLATAFORMA, pela tecnologia, agendamento e coordenação.
5.2. As parcelas remuneram serviços efetivamente prestados por cada parte e não constituem pagamento por indicação ou encaminhamento de paciente.
5.3. O repasse é devido após a consulta realizada e será pago até o 10º dia útil do mês seguinte, por Pix, mediante documento fiscal quando exigido.
5.4. Consulta reembolsada, contestada ou não realizada não gera repasse. Valor já pago será compensado no repasse seguinte.
5.5. Exames e serviços próprios da CLÍNICA não entram nesta divisão. Seus valores e repasses serão definidos em termo complementar antes de serem vendidos pela PLATAFORMA.
5.6. Cada parte recolhe os próprios tributos.

6. SERVIÇOS OPCIONAIS
6.1. A gestão digital (Instagram, Facebook e Google Perfil da Empresa, com 2 postagens por semana em cada um, e assistente virtual no WhatsApp), por R$ 3.500,00 ao mês, é opcional e depende de contratação expressa em termo próprio. A assinatura deste contrato não gera essa cobrança.

7. AUTONOMIA MÉDICA
7.1. A CLÍNICA não interferirá em diagnóstico, conduta ou prescrição. Não existe meta, cota, bônus ou pagamento ligado a prescrição, exame, produto ou encaminhamento, nem indicação de farmácia em troca de vantagem.

8. DADOS PESSOAIS E SIGILO
8.1. As partes cumprirão a Lei 13.709/2018 (LGPD), usarão os dados só para o atendimento e comunicarão incidentes em até 48 horas.
8.2. O acesso ao painel é pessoal da equipe autorizada pela CLÍNICA. É vedado enviar dados de saúde por mensagens automáticas.

9. RESPONSABILIDADE
9.1. A CLÍNICA responde pela estrutura e pela regularidade sanitária. O médico responde pelo ato médico. A PLATAFORMA responde pelo funcionamento de seus sistemas e pela cobrança.

10. DIVULGAÇÃO
10.1. A CLÍNICA autoriza o uso de nome, marca, endereço e fotos nas páginas da rede presencial e pode pedir a retirada a qualquer momento.

11. SEM VÍNCULO E SEM EXCLUSIVIDADE
11.1. Não há sociedade, franquia, vínculo de emprego ou exclusividade entre as partes.

12. VIGÊNCIA E ENCERRAMENTO
12.1. O prazo é de 12 meses a partir da aprovação, renovado por períodos iguais.
12.2. Qualquer parte pode encerrar com aviso de 30 dias, respeitados os pacientes já agendados e os repasses devidos. Perda de licença, fraude ou risco ao paciente permite encerramento imediato.

13. ASSINATURA ELETRÔNICA E FORO
13.1. Quem aceita declara ter poderes para representar a CLÍNICA. As partes aceitam a assinatura eletrônica por registro de aceite, com nome, data, hora, versão, endereço IP e código de integridade, nos termos da MP 2.200-2/2001 (art. 10, § 2º) e da Lei 14.063/2020.
13.2. Fica eleito o foro da comarca da sede da PLATAFORMA, ressalvada a competência legal obrigatória.$contrato$)
on conflict (version) do nothing;
