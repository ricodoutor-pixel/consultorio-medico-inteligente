-- Exame: reserva pela internet e pagamento na clínica. Depende de 20261212120000. Não apaga dados.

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
       where b.patient_id = v_user and b.status in ('pending_payment', 'reserved') and b.scheduled_at > now()) >= 3 then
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
    -- Exame é pago na clínica. Consulta só é cobrada com médico e CRM cadastrados; até lá, vira reserva.
    case when v_service->>'kind' = 'exame' or (v_clinic.doctor_name is null or v_clinic.doctor_crm is null)
         then 'reserved' else 'pending_payment' end)
  returning clinic_bookings.id, clinic_bookings.status;
end;
$$;

-- a_cobrar = exame já pago na clínica; as partes do médico e da plataforma são acertadas à mão.
alter table public.clinic_booking_splits drop constraint if exists clinic_booking_splits_status_check;
alter table public.clinic_booking_splits add constraint clinic_booking_splits_status_check
  check (status in ('a_repassar', 'a_cobrar', 'repassado', 'cancelado'));

create or replace function public.clinic_booking_split() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare d numeric; c numeric;
begin
  if new.status in ('refunded', 'cancelled') then
    update public.clinic_booking_splits set status = 'cancelado', updated_at = now() where booking_id = new.id and status in ('a_repassar', 'a_cobrar');
  elsif new.kind = 'exame' and new.paid_at is null and new.status = 'reserved' then
    -- A recepção desfez o atendimento: nada a acertar.
    update public.clinic_booking_splits set status = 'cancelado', updated_at = now() where booking_id = new.id and status = 'a_cobrar';
  elsif (new.paid_at is not null and new.status in ('paid', 'done')) or (new.kind = 'exame' and new.status = 'done') then
    -- Consulta de clínica com médico próprio depende de termo complementar.
    if new.kind = 'consulta' and exists (select 1 from public.partner_clinics p where p.id = new.clinic_id and p.has_own_prescriber) then
      return null;
    end if;
    select case when new.kind = 'exame' then k.exam_doctor_pct else k.split_doctor_pct end,
           case when new.kind = 'exame' then k.exam_clinic_pct else k.split_clinic_pct end
      into d, c from public.partner_clinic_contacts k where k.clinic_id = new.clinic_id;
    d := round(new.amount * coalesce(d, case when new.kind = 'exame' then 20 else 60 end) / 100, 2);
    c := round(new.amount * coalesce(c, case when new.kind = 'exame' then 60 else 20 end) / 100, 2);
    insert into public.clinic_booking_splits (booking_id, gross, doctor_amount, clinic_amount, platform_amount, status)
    values (new.id, new.amount, d, c, new.amount - d - c,
            case when new.paid_at is null then 'a_cobrar' else 'a_repassar' end)
    on conflict (booking_id) do update set status = 'a_cobrar', updated_at = now()
      where clinic_booking_splits.status = 'cancelado' and excluded.status = 'a_cobrar';
  end if;
  return null;
exception when others then
  raise warning 'clinic_booking_split: %', sqlstate; -- nunca impede a confirmação do pagamento
  return null;
end; $$;

create or replace function public.clinic_finance(_clinic uuid, _from date, _to date)
returns table (code text, service_name text, kind text, scheduled_at timestamptz, paid_at timestamptz, gross numeric, clinic_amount numeric, situation text)
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.can_manage_clinic(_clinic) then raise exception 'forbidden'; end if;
  return query
  select b.code::text, b.service_name::text, b.kind::text, b.scheduled_at, coalesce(b.paid_at, b.scheduled_at), b.amount::numeric, s.clinic_amount,
    case when s.status = 'a_cobrar' then 'na_clinica'
         when b.status in ('refunded', 'cancelled') or s.status = 'cancelado' then 'devolvido'
         when s.status = 'repassado' then case when b.paid_at is null then 'acertado' else 'repassado' end
         when b.status = 'paid_conflict' then 'remarcar'
         when b.status = 'done' then 'a_repassar' else 'aguardando' end
    from public.clinic_bookings b left join public.clinic_booking_splits s on s.booking_id = b.id
   where b.clinic_id = _clinic and (b.paid_at is not null or (b.status = 'done' and s.status in ('a_cobrar', 'repassado')))
     and (coalesce(b.paid_at, b.scheduled_at) at time zone 'America/Sao_Paulo')::date between _from and _to
   order by coalesce(b.paid_at, b.scheduled_at) desc;
end; $$;
