-- Rede presencial (/presencial). Só acréscimos: duas tabelas novas e uma função. Nada existente é alterado.

create table if not exists public.partner_clinics (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  specialty text,
  description text,
  address text,
  landmark text,
  neighborhood text,
  city text,
  state text,
  zip_code text,
  latitude double precision,
  longitude double precision,
  phone text,
  whatsapp text,
  opening_hours text,
  photos text[] not null default '{}',
  services jsonb not null default '[]'::jsonb,
  partner_pharmacies jsonb not null default '[]'::jsonb,
  doctor_name text,
  doctor_crm text,
  doctor_photo text,
  doctor_areas text,
  consultation_hours text,
  consultation_price numeric check (consultation_price is null or consultation_price > 0),
  status text not null default 'pending_approval' check (status in ('pending_approval', 'active', 'inactive')),
  created_at timestamptz not null default now(),
  -- Médico só aparece com CRM, e clínica só fica ativa com ponto no mapa.
  constraint partner_clinics_doctor_has_crm check (doctor_name is null or doctor_crm is not null),
  constraint partner_clinics_active_has_point check (status <> 'active' or (latitude is not null and longitude is not null))
);

-- CNPJ, responsável e WhatsApp do responsável ficam fora da tabela pública.
create table if not exists public.partner_clinic_contacts (
  clinic_id uuid primary key references public.partner_clinics(id) on delete cascade,
  cnpj text not null unique,
  responsible_name text not null,
  whatsapp text not null,
  created_at timestamptz not null default now()
);

alter table public.partner_clinics enable row level security;
alter table public.partner_clinic_contacts enable row level security;

revoke all on public.partner_clinics, public.partner_clinic_contacts from anon, authenticated;
grant select on public.partner_clinics to anon;
grant select, insert, update on public.partner_clinics, public.partner_clinic_contacts to authenticated;
grant all on public.partner_clinics, public.partner_clinic_contacts to service_role;

drop policy if exists "Clinicas ativas sao publicas" on public.partner_clinics;
create policy "Clinicas ativas sao publicas" on public.partner_clinics
  for select to anon, authenticated using (status = 'active');

drop policy if exists "Admin gerencia clinicas" on public.partner_clinics;
create policy "Admin gerencia clinicas" on public.partner_clinics
  for all to authenticated
  using (public.has_role(auth.uid(), 'admin'::public.app_role))
  with check (public.has_role(auth.uid(), 'admin'::public.app_role));

drop policy if exists "Admin gerencia contatos de clinicas" on public.partner_clinic_contacts;
create policy "Admin gerencia contatos de clinicas" on public.partner_clinic_contacts
  for all to authenticated
  using (public.has_role(auth.uid(), 'admin'::public.app_role))
  with check (public.has_role(auth.uid(), 'admin'::public.app_role));

-- Única porta pública de cadastro: valida, grava sempre como pendente e avisa os administradores.
create or replace function public.submit_partner_clinic(
  _name text, _cnpj text, _responsible text, _whatsapp text,
  _city text, _state text, _address text, _specialty text
) returns boolean
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_cnpj text := regexp_replace(coalesce(_cnpj, ''), '\D', '', 'g');
  v_phone text := regexp_replace(coalesce(_whatsapp, ''), '\D', '', 'g');
  v_id uuid := gen_random_uuid();
begin
  if length(trim(coalesce(_name, ''))) not between 3 and 120
     or length(trim(coalesce(_responsible, ''))) not between 3 and 120
     or length(trim(coalesce(_city, ''))) not between 2 and 80
     or length(trim(coalesce(_address, ''))) not between 8 and 240
     or length(trim(coalesce(_specialty, ''))) not between 3 and 120
     or coalesce(_state, '') !~ '^[A-Z]{2}$'
     or length(v_cnpj) <> 14
     or length(v_phone) not between 10 and 13 then
    raise exception 'invalid_input';
  end if;

  -- Um envio por vez, para o limite abaixo valer também em envios simultâneos.
  perform pg_advisory_xact_lock(hashtext('submit_partner_clinic'));

  -- CNPJ repetido responde igual, sem revelar que já existe.
  if exists (select 1 from public.partner_clinic_contacts where cnpj = v_cnpj) then
    return true;
  end if;
  if (select count(*) from public.partner_clinic_contacts where created_at > now() - interval '1 hour') >= 30 then
    raise exception 'rate_limited';
  end if;

  insert into public.partner_clinics (id, name, slug, specialty, address, city, state)
  values (v_id, trim(_name), 'clinica-' || v_id::text, trim(_specialty), trim(_address), trim(_city), _state);

  insert into public.partner_clinic_contacts (clinic_id, cnpj, responsible_name, whatsapp)
  values (v_id, v_cnpj, trim(_responsible), v_phone);

  -- Aviso interno sem dado pessoal; se falhar, o cadastro continua salvo.
  begin
    insert into public.notifications (user_id, title, message, type, action_url)
    select r.user_id, 'Nova clínica para análise',
           'Pedido de parceria presencial em ' || trim(_city) || '/' || _state || '. Retorno em até 12 horas.',
           'alert', '/admin'
      from public.user_roles r where r.role = 'admin'::public.app_role;
  exception when others then
    raise warning 'submit_partner_clinic: aviso interno falhou (%)', sqlstate;
  end;

  return true;
end;
$$;

revoke all on function public.submit_partner_clinic(text, text, text, text, text, text, text, text) from public;
grant execute on function public.submit_partner_clinic(text, text, text, text, text, text, text, text) to anon, authenticated;

-- Primeira unidade. Nome/CRM do médico (Dr. Pedro Moreira) e farmácias ficam vazios até o CRM ser conferido.
insert into public.partner_clinics
  (name, slug, specialty, description, address, landmark, neighborhood, city, state, zip_code, latitude, longitude,
   opening_hours, services, photos, doctor_photo, doctor_areas, consultation_hours, consultation_price, status)
values (
  '1Cor (UMCOR) — Unidade Barueri / Alphaville', '1cor-umcor-barueri-alphaville', 'Cardiologia clínica e esportiva',
  'Médico prescritor presencial em Barueri/Alphaville, além de cardiologia e exames do coração no mesmo endereço.',
  'Av. Henriqueta Mendes Guerra, 616', 'Ao lado da estação Barueri da CPTM', 'Vila São João', 'Barueri', 'SP', '06402-215', -23.5113, -46.8763,
  'Segunda a sexta, das 8h30 às 18h; sábados, das 8h30 às 13h',
  '[{"name":"Consulta presencial com médico prescritor","price":450},{"name":"Cardiologia clínica e esportiva"},{"name":"Reabilitação cardíaca"},{"name":"Eletrocardiograma (ECG)","price":75},{"name":"Teste Ergométrico","price":175},{"name":"Holter 24h","price":175},{"name":"MAPA 24h","price":175},{"name":"Ergoespirometria","price":580}]'::jsonb,
  array['/clinicas/1cor-barueri-1.webp', '/clinicas/1cor-barueri-2.webp', '/clinicas/1cor-barueri-3.webp'], '/clinicas/dr-pedro-moreira.webp',
  'Clínica geral, medicina integrativa e medicina de família', 'Segunda a sexta, das 10h às 17h, com 1 hora de almoço',
  450, 'active')
on conflict (slug) do nothing;
