-- Presencial (11/12/2026, pedido do Dr. Edilson): contato só pela Planta y Raiz, segunda a sexta das 7h às 17h,
-- pagamento antecipado (Pix ou cartão), reserva provisória de 15 minutos e conferência do comprovante.
-- Só acrescenta ou troca textos; nenhum registro é apagado e nenhum preço muda.

alter table public.clinic_bookings
  add column if not exists patient_cpf text,
  add column if not exists patient_email text,
  add column if not exists payment_method text;

-- Os contatos diretos da clínica saem do cadastro público e ficam guardados aqui, sem acesso pelo site.
create table if not exists public.partner_clinic_contact_history (
  clinic_id uuid not null references public.partner_clinics(id),
  contact jsonb not null,
  saved_at timestamptz not null default now()
);
alter table public.partner_clinic_contact_history enable row level security;
revoke all on public.partner_clinic_contact_history from anon, authenticated;
grant all on public.partner_clinic_contact_history to service_role;
insert into public.partner_clinic_contact_history (clinic_id, contact)
select c.id, c.public_contact from public.partner_clinics c where c.public_contact ?| '{phone,whatsapp,email}';

create or replace function public.clinic_available_slots(_slug text, _service_id text)
returns setof timestamptz
language sql stable security definer set search_path to 'public' as $$
  select t.ts
    from public.partner_clinics c
    cross join lateral jsonb_array_elements(c.services) s
    cross join lateral generate_series(1, 45) n
    cross join lateral (select (now() at time zone 'America/Sao_Paulo')::date + n as d) days
    cross join lateral (
      select make_time(x, 0, 0) as h from unnest(c.slot_hours) x
       where extract(isodow from days.d) < 6 and (s->>'kind' = 'consulta' or c.exam_times is null)
      union
      select x from unnest(c.exam_times) x where s->>'kind' = 'exame' and extract(isodow from days.d) < 6
      union
      select x from unnest(c.exam_times_saturday) x where s->>'kind' = 'exame' and extract(isodow from days.d) = 6
    ) hs
    cross join lateral (select (days.d + hs.h) at time zone 'America/Sao_Paulo' as ts) t
   where c.slug = _slug
     and c.status = 'active'
     and s->>'id' = _service_id
     and s->>'kind' in ('consulta', 'exame')
     and (s->>'price')::numeric > 0
     and (c.closed_from is null or c.closed_until is null or days.d not between c.closed_from and c.closed_until)
     and days.d >= coalesce(nullif(s->>'from', '')::date, days.d)
     and (s->>'kind' <> 'consulta' or not exists (select 1 from public.clinic_prescriber_schedule p where p.clinic_id = c.id)
          or exists (select 1 from public.clinic_prescriber_schedule p where p.clinic_id = c.id and extract(isodow from days.d)::int = any(p.weekdays)))
     and not exists (select 1 from public.clinic_blocks k where k.clinic_id = c.id and k.starts_at = t.ts)
     and not exists (
       select 1 from public.clinic_bookings b
        where b.clinic_id = c.id and b.kind = s->>'kind' and b.scheduled_at = t.ts
          and (b.status in ('reserved', 'paid', 'done')
               or (b.status = 'pending_payment' and b.created_at > now() - interval '15 minutes')))
   order by t.ts;
$$;

drop function if exists public.create_clinic_booking(text, text, timestamptz, text, text);
create or replace function public.create_clinic_booking(
  _slug text, _service_id text, _at timestamptz, _name text, _whatsapp text, _cpf text default null, _email text default null
) returns table (id uuid, status text)
language plpgsql
security definer
set search_path to 'public'
as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_phone text := regexp_replace(coalesce(_whatsapp, ''), '\D', '', 'g');
  v_cpf text := regexp_replace(coalesce(_cpf, ''), '\D', '', 'g');
  v_email text := lower(trim(coalesce(_email, '')));
  v_name text := trim(regexp_replace(coalesce(_name, ''), '[[:cntrl:]]', ' ', 'g'));
  v_clinic public.partner_clinics;
  v_service jsonb;
begin
  if v_user is null then raise exception 'login_required'; end if;
  if length(v_name) not between 3 and 120 or length(v_phone) not between 10 and 13
     or length(v_cpf) <> 11 or v_email !~ '^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,24}$' then
    raise exception 'invalid_input';
  end if;

  select * into v_clinic from public.partner_clinics c where c.slug = _slug and c.status = 'active';
  if not found then raise exception 'clinic_not_found'; end if;
  select s into v_service from jsonb_array_elements(v_clinic.services) s where s->>'id' = _service_id limit 1;
  if v_service is null then raise exception 'service_not_found'; end if;
  -- Consulta só abre com médico aprovado e CRM na unidade.
  if v_service->>'kind' = 'consulta' and (v_clinic.doctor_name is null or v_clinic.doctor_crm is null) then
    raise exception 'doctor_required';
  end if;

  -- Uma criação por vez em cada clínica: libera o que não foi pago em 15 minutos e evita horário duplicado.
  perform pg_advisory_xact_lock(hashtext('clinic_booking:' || v_clinic.id::text));
  update public.clinic_bookings b set status = 'cancelled'
   where b.clinic_id = v_clinic.id and b.status = 'pending_payment' and b.created_at <= now() - interval '15 minutes';

  if (select count(*) from public.clinic_bookings b
       where b.patient_id = v_user and b.status in ('pending_payment', 'reserved') and b.scheduled_at > now()) >= 3 then
    raise exception 'too_many_open';
  end if;
  if not exists (select 1 from public.clinic_available_slots(_slug, _service_id) x where x = _at) then
    raise exception 'slot_taken';
  end if;

  -- Exame e consulta: o horário só é confirmado pelo pagamento aprovado no Mercado Pago.
  return query
  insert into public.clinic_bookings
    (clinic_id, patient_id, patient_name, patient_whatsapp, patient_cpf, patient_email, service_id, service_name, kind, amount, scheduled_at, status)
  values (v_clinic.id, v_user, v_name, v_phone, v_cpf, v_email, _service_id, v_service->>'name', v_service->>'kind',
    (v_service->>'price')::numeric, _at, 'pending_payment')
  returning clinic_bookings.id, clinic_bookings.status;
end;
$$;
revoke all on function public.create_clinic_booking(text, text, timestamptz, text, text, text, text) from public, anon;
grant execute on function public.create_clinic_booking(text, text, timestamptz, text, text, text, text) to authenticated;

-- A clínica não recebe o telefone do paciente; horário ainda não pago não aparece para ela.
create or replace function public.clinic_agenda(_clinic uuid, _from date, _to date)
returns table (id uuid, code text, patient_name text, patient_whatsapp text, service_name text, kind text, amount numeric,
  scheduled_at timestamptz, status text, attendance text, paid boolean,
  trip_status text, trip_km numeric, trip_minutes int, trip_updated_at timestamptz)
language plpgsql stable security definer set search_path to 'public' as $$
#variable_conflict use_column
begin
  if not public.can_manage_clinic(_clinic) then raise exception 'forbidden'; end if;
  return query
  select b.id, b.code, b.patient_name, null::text, b.service_name, b.kind, b.amount, b.scheduled_at, b.status,
         b.attendance, b.paid_at is not null, t.status, t.km, t.minutes, t.updated_at
    from public.clinic_bookings b left join public.clinic_trips t on t.booking_id = b.id
   where b.clinic_id = _clinic
     and (b.scheduled_at at time zone 'America/Sao_Paulo')::date between _from and _to
     and b.status in ('reserved', 'paid', 'done', 'paid_conflict')
   order by b.scheduled_at limit 1000;
end; $$;

-- Conferir comprovante: a recepção lê o QR ou digita o código.
create or replace function public.clinic_check_receipt(_clinic uuid, _code text)
returns table (id uuid, code text, patient_name text, service_name text, scheduled_at timestamptz, status text, attendance text, paid boolean)
language plpgsql stable security definer set search_path to 'public' as $$
#variable_conflict use_column
begin
  if not public.can_manage_clinic(_clinic) then raise exception 'forbidden'; end if;
  return query
  select b.id, b.code, b.patient_name, b.service_name, b.scheduled_at, b.status, b.attendance, b.paid_at is not null
    from public.clinic_bookings b where b.clinic_id = _clinic and b.code = upper(trim(_code));
end; $$;
revoke all on function public.clinic_check_receipt(uuid, text) from public, anon;
grant execute on function public.clinic_check_receipt(uuid, text) to authenticated;

-- DADOS 1COR: textos, horários e contatos. Preços, médico e fotos não mudam.
update public.partner_clinics c set
  opening_hours = $p$Segunda a sexta, das 7h às 17h; sábados, das 8h30 às 13h$p$,
  consultation_hours = $p$Segunda a sexta, das 7h às 17h$p$,
  description = $p$Cardiologia e exames do coração em Barueri e Alphaville.$p$,
  public_contact = c.public_contact - 'phone' - 'whatsapp' - 'email',
  exam_times = '{07:00,08:00,09:00,10:00,11:00,13:00,14:00,15:00,16:00}',
  slot_hours = '{7,8,9,10,11,13,14,15,16}',
  page = c.page || jsonb_build_object('faq', $p$[{"q":"Onde fica a Clínica 1Cor (UMCOR) em Barueri?","a":"Na Av. Henriqueta Mendes Guerra, 616, Vila São João, Barueri, SP, CEP 06402-215, ao lado da estação Barueri da CPTM e perto de Alphaville e Tamboré."},{"q":"Quais exames posso agendar e quanto custam?","a":"Eletrocardiograma R$ 75, teste ergométrico R$ 175, Holter 24h R$ 175, MAPA 24h R$ 175, ecocardiograma transtorácico com Doppler R$ 250 e ergoespirometria R$ 580. O horário é confirmado pela internet, com pagamento por Pix ou cartão."},{"q":"A clínica atende aos sábados?","a":"Sim, das 8h30 às 13h. De segunda a sexta, das 7h às 17h."},{"q":"A 1Cor tem unidade em Alphaville?","a":"Sim, um consultório na Alameda Madeira, 258, sala 308. Os exames são feitos na unidade da Av. Henriqueta Mendes Guerra, 616."},{"q":"A 1Cor aceita plano de saúde?","a":"O atendimento é particular."},{"q":"Como falo sobre o meu agendamento?","a":"Fale com a Planta y Raiz pelo WhatsApp (11) 99136-3154 ou pelo chat do site."}]$p$::jsonb, 'prep_note', $p$Fonte: orientações da 1Cor. Em caso de dúvida, fale com a Planta y Raiz.$p$::text, 'highlights', $p$["Desde 2010 · equipe formada no Incor","Particular · Pix ou cartão","Sábados até 13h","Responsável técnico: Dr. Joezer Duarte Carvalho (CRM-SP 137467)"]$p$::jsonb)
 where c.slug = '1cor-umcor-barueri-alphaville';
