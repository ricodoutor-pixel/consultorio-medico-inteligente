-- Consulta presencial "em breve" até haver médico aprovado com CRM na unidade. Não apaga dados nem muda preços.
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
  -- Consulta só abre com médico aprovado e CRM na unidade.
  if v_service->>'kind' = 'consulta' and (v_clinic.doctor_name is null or v_clinic.doctor_crm is null) then
    raise exception 'doctor_required';
  end if;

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
    -- Exame é pago na clínica; consulta é cobrada por Pix.
    case when v_service->>'kind' = 'exame'
         then 'reserved' else 'pending_payment' end)
  returning clinic_bookings.id, clinic_bookings.status;
end;
$$;

update public.partner_clinics
   set description = 'Cardiologia e exames do coração em Barueri e Alphaville. Em breve: consulta com médico prescritor.'
 where slug = '1cor-umcor-barueri-alphaville' and doctor_crm is null;
