-- Painel da clínica parceira. Depende de 20261210150000_clinic_bookings.sql. Só acréscimos.

-- Decisão do dono (12/2026): o médico pode aparecer antes do número do CRM.
-- A cobrança da consulta continua presa a nome + CRM em create_clinic_booking.
alter table public.partner_clinics drop constraint if exists partner_clinics_doctor_has_crm;
update public.partner_clinics set doctor_name = 'Dr. Pedro Moreira'
 where slug = '1cor-umcor-barueri-alphaville' and doctor_name is null;

create table if not exists public.clinic_members (
  clinic_id uuid not null references public.partner_clinics(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (clinic_id, user_id)
);

-- Horários que a própria clínica fechou (almoço estendido, agenda de balcão, feriado).
create table if not exists public.clinic_blocks (
  clinic_id uuid not null references public.partner_clinics(id) on delete cascade,
  starts_at timestamptz not null,
  primary key (clinic_id, starts_at)
);

-- Deslocamento do paciente: só tempo e distância, nunca a posição dele.
create table if not exists public.clinic_trips (
  booking_id uuid primary key references public.clinic_bookings(id) on delete cascade,
  status text not null check (status in ('on_the_way', 'arrived')),
  km numeric check (km between 0 and 5000),
  minutes int check (minutes between 0 and 6000),
  updated_at timestamptz not null default now()
);

alter table public.clinic_bookings
  add column if not exists attendance text check (attendance in ('arrived', 'done', 'no_show'));

alter table public.clinic_members enable row level security;
alter table public.clinic_blocks enable row level security;
alter table public.clinic_trips enable row level security;
revoke all on public.clinic_members, public.clinic_blocks, public.clinic_trips from anon, authenticated;
grant select on public.clinic_members to authenticated;
grant all on public.clinic_members, public.clinic_blocks, public.clinic_trips to service_role;

drop policy if exists "Membro le o proprio vinculo" on public.clinic_members;
create policy "Membro le o proprio vinculo" on public.clinic_members
  for select to authenticated
  using (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'::public.app_role));

create or replace function public.can_manage_clinic(_clinic uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select auth.uid() is not null and (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    or exists (select 1 from public.clinic_members m where m.clinic_id = _clinic and m.user_id = auth.uid()));
$$;

-- O admin liga uma conta já criada ao painel da clínica.
create or replace function public.admin_link_clinic_member(_clinic uuid, _email text) returns boolean
language plpgsql security definer set search_path to 'public' as $$
declare v_user uuid;
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin'::public.app_role) then raise exception 'forbidden'; end if;
  select id into v_user from auth.users where lower(email) = lower(trim(_email));
  if v_user is null then return false; end if;
  insert into public.clinic_members (clinic_id, user_id) values (_clinic, v_user) on conflict do nothing;
  return true;
end; $$;

-- Agenda: só as colunas que a recepção precisa (sem Pix nem identificador do paciente).
create or replace function public.clinic_agenda(_clinic uuid, _from date, _to date)
returns table (id uuid, code text, patient_name text, patient_whatsapp text, service_name text, kind text, amount numeric,
  scheduled_at timestamptz, status text, attendance text, paid boolean,
  trip_status text, trip_km numeric, trip_minutes int, trip_updated_at timestamptz)
language plpgsql stable security definer set search_path to 'public' as $$
#variable_conflict use_column
begin
  if not public.can_manage_clinic(_clinic) then raise exception 'forbidden'; end if;
  return query
  select b.id, b.code, b.patient_name, b.patient_whatsapp, b.service_name, b.kind, b.amount, b.scheduled_at, b.status,
         b.attendance, b.paid_at is not null, t.status, t.km, t.minutes, t.updated_at
    from public.clinic_bookings b left join public.clinic_trips t on t.booking_id = b.id
   where b.clinic_id = _clinic
     and (b.scheduled_at at time zone 'America/Sao_Paulo')::date between _from and _to
     and (b.status in ('reserved', 'paid', 'done', 'paid_conflict')
          or (b.status = 'pending_payment' and b.created_at > now() - interval '40 minutes'))
   order by b.scheduled_at limit 1000;
end; $$;

create or replace function public.clinic_blocked_slots(_clinic uuid, _from date, _to date) returns setof timestamptz
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.can_manage_clinic(_clinic) then raise exception 'forbidden'; end if;
  return query select k.starts_at from public.clinic_blocks k
   where k.clinic_id = _clinic and (k.starts_at at time zone 'America/Sao_Paulo')::date between _from and _to;
end; $$;

create or replace function public.clinic_set_block(_clinic uuid, _at timestamptz, _blocked boolean) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.can_manage_clinic(_clinic) then raise exception 'forbidden'; end if;
  if _at < now() or _at > now() + interval '1 year' then raise exception 'invalid_input'; end if;
  if _blocked then insert into public.clinic_blocks values (_clinic, _at) on conflict do nothing;
  else delete from public.clinic_blocks where clinic_id = _clinic and starts_at = _at; end if;
end; $$;

-- Presença. Nunca altera valor nem pagamento.
create or replace function public.clinic_mark_attendance(_booking uuid, _action text) returns void
language plpgsql security definer set search_path to 'public' as $$
declare b public.clinic_bookings;
begin
  select * into b from public.clinic_bookings where id = _booking for update;
  if not found or not public.can_manage_clinic(b.clinic_id) then raise exception 'forbidden'; end if;
  if b.status not in ('paid', 'reserved', 'done') then raise exception 'invalid_status'; end if;
  if _action in ('done', 'no_show') and b.scheduled_at > now() + interval '1 hour' then raise exception 'too_early'; end if;
  if _action = 'undo' then
    update public.clinic_bookings set attendance = null,
      status = case when paid_at is not null then 'paid' else 'reserved' end where id = _booking;
  elsif _action = 'done' then
    update public.clinic_bookings set attendance = 'done', status = 'done' where id = _booking;
  elsif _action in ('arrived', 'no_show') and b.status <> 'done' then
    update public.clinic_bookings set attendance = _action where id = _booking;
  else raise exception 'invalid_input'; end if;
end; $$;

-- O próprio paciente avisa, no dia, quanto falta para chegar. 'stopped' apaga o aviso.
create or replace function public.clinic_share_trip(_booking uuid, _status text, _km numeric, _minutes int) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  if not exists (select 1 from public.clinic_bookings b where b.id = _booking and b.patient_id = auth.uid()
       and b.status in ('paid', 'reserved')
       and (b.scheduled_at at time zone 'America/Sao_Paulo')::date = (now() at time zone 'America/Sao_Paulo')::date) then
    raise exception 'forbidden';
  end if;
  delete from public.clinic_trips where updated_at < now() - interval '1 day';
  if _status = 'stopped' then
    delete from public.clinic_trips where booking_id = _booking;
  else
    insert into public.clinic_trips (booking_id, status, km, minutes) values (_booking, _status, round(_km, 1), _minutes)
    on conflict (booking_id) do update set status = excluded.status, km = excluded.km, minutes = excluded.minutes, updated_at = now();
  end if;
end; $$;

-- Desempenho: totais pela data do atendimento; recebido pela data do pagamento. Sem dado de paciente.
create or replace function public.clinic_performance(_clinic uuid, _from date, _to date) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare r jsonb;
begin
  if not public.can_manage_clinic(_clinic) then raise exception 'forbidden'; end if;
  with b as (
    select *, (scheduled_at at time zone 'America/Sao_Paulo')::date as d,
           (paid_at at time zone 'America/Sao_Paulo')::date as pd
      from public.clinic_bookings where clinic_id = _clinic
  ), a as (select * from b where d between _from and _to)
  select jsonb_build_object(
    'agendados', (select count(*) from a where status in ('paid', 'reserved', 'done')),
    'pagos', (select count(*) from a where status in ('paid', 'done') and paid_at is not null),
    'sem_pagamento', (select count(*) from a where status in ('reserved', 'done') and paid_at is null),
    'realizados', (select count(*) from a where status = 'done'),
    'faltas', (select count(*) from a where attendance = 'no_show' and status in ('paid', 'reserved')),
    'cancelados', (select count(*) from a where status in ('cancelled', 'refunded')),
    'recebido', (select coalesce(sum(amount), 0) from b where pd between _from and _to and status in ('paid', 'done')),
    'servicos', (select coalesce(jsonb_agg(x order by x.total desc, x.nome), '[]') from
       (select service_name as nome, count(*) as total from a where status in ('paid', 'reserved', 'done') group by 1) x)
  ) into r;
  return r;
end; $$;

-- Mesma função de horários, agora sem os fechados pela clínica.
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
     and not exists (select 1 from public.clinic_blocks k where k.clinic_id = c.id and k.starts_at = t.ts)
     and not exists (
       select 1 from public.clinic_bookings b
        where b.clinic_id = c.id and b.kind = s->>'kind' and b.scheduled_at = t.ts
          and (b.status in ('reserved', 'paid', 'done')
               or (b.status = 'pending_payment' and b.created_at > now() - interval '40 minutes')))
   order by t.ts;
$$;

revoke all on function public.can_manage_clinic(uuid), public.admin_link_clinic_member(uuid, text),
  public.clinic_agenda(uuid, date, date), public.clinic_blocked_slots(uuid, date, date),
  public.clinic_set_block(uuid, timestamptz, boolean), public.clinic_mark_attendance(uuid, text),
  public.clinic_share_trip(uuid, text, numeric, int), public.clinic_performance(uuid, date, date) from public, anon;
grant execute on function public.admin_link_clinic_member(uuid, text),
  public.clinic_agenda(uuid, date, date), public.clinic_blocked_slots(uuid, date, date),
  public.clinic_set_block(uuid, timestamptz, boolean), public.clinic_mark_attendance(uuid, text),
  public.clinic_share_trip(uuid, text, numeric, int), public.clinic_performance(uuid, date, date) to authenticated;
