-- Agendamentos da rede presencial. Depende de 20261210140000_partner_clinics.sql. Só acréscimos.
-- Não usa public.appointments de propósito: consulta paga lá entra na fila de telemedicina.

alter table public.partner_clinics
  add column if not exists slot_hours int[] not null default '{10,11,13,14,15,16}',
  add column if not exists closed_from date,
  add column if not exists closed_until date;

create table if not exists public.clinic_bookings (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  clinic_id uuid not null references public.partner_clinics(id),
  patient_id uuid not null references auth.users(id),
  patient_name text not null,
  patient_whatsapp text not null,
  service_id text not null,
  service_name text not null,
  kind text not null check (kind in ('consulta', 'exame')),
  amount numeric not null check (amount > 0),
  scheduled_at timestamptz not null,
  -- reserved: sem cobrança (consulta de clínica ainda sem médico com CRM). paid_conflict: pago depois de o horário ser ocupado.
  status text not null default 'pending_payment'
    check (status in ('pending_payment', 'reserved', 'paid', 'done', 'cancelled', 'refunded', 'paid_conflict')),
  payment_id text,
  qr_code text,
  qr_code_base64 text,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index if not exists clinic_bookings_one_per_slot
  on public.clinic_bookings (clinic_id, kind, scheduled_at)
  where status in ('pending_payment', 'reserved', 'paid', 'done');
create index if not exists clinic_bookings_patient on public.clinic_bookings (patient_id, created_at desc);

alter table public.clinic_bookings enable row level security;
revoke all on public.clinic_bookings from anon, authenticated;
grant select on public.clinic_bookings to authenticated;
grant update (status) on public.clinic_bookings to authenticated;
grant all on public.clinic_bookings to service_role;

drop policy if exists "Paciente ou admin le agendamento" on public.clinic_bookings;
create policy "Paciente ou admin le agendamento" on public.clinic_bookings
  for select to authenticated
  using (patient_id = auth.uid() or public.has_role(auth.uid(), 'admin'::public.app_role));

drop policy if exists "Admin atualiza situacao" on public.clinic_bookings;
create policy "Admin atualiza situacao" on public.clinic_bookings
  for update to authenticated
  using (public.has_role(auth.uid(), 'admin'::public.app_role))
  with check (public.has_role(auth.uid(), 'admin'::public.app_role));

-- Horários livres, sempre calculados aqui: segunda a sexta, de amanhã até 45 dias, fora do recesso da clínica.
create or replace function public.clinic_available_slots(_slug text, _service_id text)
returns setof timestamptz
language sql
stable
security definer
set search_path to 'public'
as $$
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
     and not exists (
       select 1 from public.clinic_bookings b
        where b.clinic_id = c.id and b.kind = s->>'kind' and b.scheduled_at = t.ts
          and (b.status in ('reserved', 'paid', 'done')
               or (b.status = 'pending_payment' and b.created_at > now() - interval '40 minutes')))
   order by t.ts;
$$;

-- Cria o agendamento. Preço, horário e necessidade de pagamento vêm do banco, nunca do navegador.
create or replace function public.create_clinic_booking(
  _slug text, _service_id text, _at timestamptz, _name text, _whatsapp text
) returns table (id uuid, status text)
language plpgsql
security definer
set search_path to 'public'
as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_phone text := regexp_replace(coalesce(_whatsapp, ''), '\D', '', 'g');
  v_name text := trim(regexp_replace(coalesce(_name, ''), '[[:cntrl:]]', ' ', 'g'));
  v_clinic public.partner_clinics;
  v_service jsonb;
begin
  if v_user is null then raise exception 'login_required'; end if;
  if length(v_name) not between 3 and 120 or length(v_phone) not between 10 and 13 then
    raise exception 'invalid_input';
  end if;

  select * into v_clinic from public.partner_clinics c where c.slug = _slug and c.status = 'active';
  if not found then raise exception 'clinic_not_found'; end if;
  select s into v_service from jsonb_array_elements(v_clinic.services) s where s->>'id' = _service_id limit 1;
  if v_service is null then raise exception 'service_not_found'; end if;

  -- Uma criação por vez em cada clínica: libera Pix vencido e evita horário duplicado.
  perform pg_advisory_xact_lock(hashtext('clinic_booking:' || v_clinic.id::text));
  update public.clinic_bookings b set status = 'cancelled'
   where b.clinic_id = v_clinic.id and b.status = 'pending_payment' and b.created_at <= now() - interval '40 minutes';

  if (select count(*) from public.clinic_bookings b
       where b.patient_id = v_user and b.status in ('pending_payment', 'reserved')) >= 3 then
    raise exception 'too_many_open';
  end if;
  if not exists (select 1 from public.clinic_available_slots(_slug, _service_id) x where x = _at) then
    raise exception 'slot_taken';
  end if;

  return query
  insert into public.clinic_bookings
    (clinic_id, patient_id, patient_name, patient_whatsapp, service_id, service_name, kind, amount, scheduled_at, status)
  values (
    v_clinic.id, v_user, v_name, v_phone, _service_id, v_service->>'name', v_service->>'kind',
    (v_service->>'price')::numeric, _at,
    -- Consulta médica só é cobrada com médico e CRM cadastrados; até lá, vira reserva sem pagamento.
    case when v_service->>'kind' = 'consulta' and (v_clinic.doctor_name is null or v_clinic.doctor_crm is null)
         then 'reserved' else 'pending_payment' end)
  returning clinic_bookings.id, clinic_bookings.status;
end;
$$;

revoke all on function public.clinic_available_slots(text, text) from public;
revoke all on function public.create_clinic_booking(text, text, timestamptz, text, text) from public, anon;
grant execute on function public.clinic_available_slots(text, text) to anon, authenticated;
grant execute on function public.create_clinic_booking(text, text, timestamptz, text, text) to authenticated;

-- Fotos das clínicas: leitura pública, envio só pelo admin.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('clinic-photos', 'clinic-photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "Admin envia fotos de clinicas" on storage.objects;
create policy "Admin envia fotos de clinicas" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'clinic-photos' and public.has_role(auth.uid(), 'admin'::public.app_role));

-- 1Cor: exames até 20/12/2026; volta em 05/01/2027, quando começam as consultas.
update public.partner_clinics set
  closed_from = '2026-12-21',
  closed_until = '2027-01-04',
  services = '[{"id":"consulta","name":"Consulta presencial com médico prescritor","price":450,"kind":"consulta","from":"2027-01-05"},{"id":"ecg","name":"Eletrocardiograma (ECG)","price":75,"kind":"exame"},{"id":"ergometrico","name":"Teste Ergométrico","price":175,"kind":"exame"},{"id":"holter","name":"Holter 24h","price":175,"kind":"exame"},{"id":"mapa","name":"MAPA 24h","price":175,"kind":"exame"},{"id":"ergoespirometria","name":"Ergoespirometria","price":580,"kind":"exame"},{"id":"cardiologia","name":"Cardiologia clínica e esportiva"},{"id":"reabilitacao","name":"Reabilitação cardíaca"}]'::jsonb
where slug = '1cor-umcor-barueri-alphaville';
