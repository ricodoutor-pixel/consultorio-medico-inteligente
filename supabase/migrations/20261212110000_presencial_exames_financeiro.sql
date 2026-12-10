-- Exames 60% clínica / 20% médico / 20% plataforma, contratos V2 e financeiro no painel da clínica.
-- Depende de 20261212100000_presencial_expansao.sql. Não apaga dados.

alter table public.partner_clinics add column if not exists unit_label text;
update public.partner_clinics set unit_label = 'Primeira unidade parceira de atendimento presencial. Sede matriz Planta y Raiz em Alphaville, São Paulo.'
 where slug = '1cor-umcor-barueri-alphaville' and unit_label is null;

alter table public.partner_clinic_contacts
  add column if not exists exam_doctor_pct numeric not null default 20,
  add column if not exists exam_clinic_pct numeric not null default 60,
  add column if not exists exam_platform_pct numeric not null default 20;
alter table public.partner_clinic_contacts drop constraint if exists partner_clinic_contacts_exam_split_100;
alter table public.partner_clinic_contacts add constraint partner_clinic_contacts_exam_split_100
  check (exam_doctor_pct >= 0 and exam_clinic_pct >= 0 and exam_platform_pct >= 0
         and exam_doctor_pct + exam_clinic_pct + exam_platform_pct = 100);

create or replace function public.clinic_booking_split() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare d numeric; c numeric;
begin
  if new.status in ('refunded', 'cancelled') then
    update public.clinic_booking_splits set status = 'cancelado', updated_at = now() where booking_id = new.id and status = 'a_repassar';
  elsif new.paid_at is not null and new.status in ('paid', 'done') then
    -- Consulta de clínica com médico próprio depende de termo complementar.
    if new.kind = 'consulta' and exists (select 1 from public.partner_clinics p where p.id = new.clinic_id and p.has_own_prescriber) then
      return null;
    end if;
    select case when new.kind = 'exame' then k.exam_doctor_pct else k.split_doctor_pct end,
           case when new.kind = 'exame' then k.exam_clinic_pct else k.split_clinic_pct end
      into d, c from public.partner_clinic_contacts k where k.clinic_id = new.clinic_id;
    d := round(new.amount * coalesce(d, case when new.kind = 'exame' then 20 else 60 end) / 100, 2);
    c := round(new.amount * coalesce(c, case when new.kind = 'exame' then 60 else 20 end) / 100, 2);
    insert into public.clinic_booking_splits (booking_id, gross, doctor_amount, clinic_amount, platform_amount)
    values (new.id, new.amount, d, c, new.amount - d - c) on conflict (booking_id) do nothing;
  end if;
  return null;
exception when others then
  raise warning 'clinic_booking_split: %', sqlstate; -- nunca impede a confirmação do pagamento
  return null;
end; $$;

-- Financeiro da própria clínica: sem nome de paciente e só a parte dela.
create or replace function public.clinic_finance(_clinic uuid, _from date, _to date)
returns table (code text, service_name text, kind text, scheduled_at timestamptz, paid_at timestamptz, gross numeric, clinic_amount numeric, situation text)
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.can_manage_clinic(_clinic) then raise exception 'forbidden'; end if;
  return query
  select b.code::text, b.service_name::text, b.kind::text, b.scheduled_at, b.paid_at, b.amount::numeric, s.clinic_amount,
    case when b.status in ('refunded', 'cancelled') or s.status = 'cancelado' then 'devolvido'
         when s.status = 'repassado' then 'repassado'
         when b.status = 'paid_conflict' then 'remarcar'
         when b.status = 'done' then 'a_repassar' else 'aguardando' end
    from public.clinic_bookings b left join public.clinic_booking_splits s on s.booking_id = b.id
   where b.clinic_id = _clinic and b.paid_at is not null
     and (b.paid_at at time zone 'America/Sao_Paulo')::date between _from and _to
   order by b.paid_at desc;
end; $$;
revoke all on function public.clinic_finance(uuid, date, date) from public, anon;
grant execute on function public.clinic_finance(uuid, date, date) to authenticated;

-- Contratos V2. A V1 fica guardada, só deixa de ser oferecida.
insert into public.b2b_contracts (version, kind, title, body)
select replace(version, '-V1', '-V2'), kind, title,
  replace(replace(replace(replace(replace(body,
    'pagamento ligado a prescrição, exame, produto', 'pagamento ligado a prescrição, solicitação de exame, produto'),
    'O repasse é devido após a consulta realizada', 'O repasse é devido após o atendimento realizado'),
    'Consulta reembolsada, contestada ou não realizada não gera repasse.', 'Atendimento reembolsado, contestado ou não realizado não gera repasse.'),
    '5.5. Exames e serviços próprios da CLÍNICA não entram nesta divisão. Seus valores e repasses serão definidos em termo complementar antes de serem vendidos pela PLATAFORMA.',
    '5.5. Cada exame agendado, pago e confirmado pelo sistema será dividido assim: 60% para a CLÍNICA, pela estrutura, equipe e equipamentos; 20% para o médico que executar ou laudar o exame; 20% para a PLATAFORMA, pela tecnologia, agendamento e coordenação. Quem apenas solicita o exame nada recebe por isso. Outros serviços da CLÍNICA dependem de termo complementar.'),
    '5.5. Nenhuma outra taxa da PLATAFORMA incide sobre a consulta presencial sob demanda.',
    '5.5. Cada exame agendado, pago e confirmado pelo sistema será dividido assim: 60% para a clínica, pela estrutura, equipe e equipamentos; 20% para o médico que executar ou laudar o exame; 20% para a PLATAFORMA, pela tecnologia, agendamento e coordenação. Quem apenas solicita o exame nada recebe por isso. Nenhuma outra taxa da PLATAFORMA incide sobre esses atendimentos.')
from public.b2b_contracts where version in ('B2B-PRESENCIAL-MEDICO-V1', 'B2B-PRESENCIAL-CLINICA-V1')
on conflict (version) do nothing;

do $$ begin
  if (select count(*) from public.b2b_contracts where version like '%-V2'
       and body like '%Cada exame agendado%' and body like '%solicitação de exame%' and body like '%após o atendimento realizado%') <> 2 then
    raise exception 'contract_v2_incomplete';
  end if;
end $$;
update public.b2b_contracts set active = (version like '%-V2') where version like 'B2B-PRESENCIAL-%';
