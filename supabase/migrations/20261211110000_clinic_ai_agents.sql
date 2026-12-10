-- Agente de WhatsApp próprio de cada clínica parceira. Depende de 20261211100000_clinic_dashboard.sql. Só acréscimos.

alter table public.partner_clinics
  add column if not exists short_name text,
  add column if not exists target_neighborhoods text[] not null default '{}';

-- O servidor (chave de serviço, com JWT já verificado pelo PostgREST) também consulta os totais, para o relatório diário.
create or replace function public.can_manage_clinic(_clinic uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'role', '') = 'service_role'
    or (auth.uid() is not null and (
      public.has_role(auth.uid(), 'admin'::public.app_role)
      or exists (select 1 from public.clinic_members m where m.clinic_id = _clinic and m.user_id = auth.uid())));
$$;
grant execute on function public.can_manage_clinic(uuid) to authenticated, service_role;
grant execute on function public.clinic_performance(uuid, date, date) to service_role;

create table if not exists public.clinic_ai_agents (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null unique references public.partner_clinics(id) on delete cascade,
  agent_name text not null default 'Assistente virtual',
  agent_whatsapp_phone text unique,
  evolution_instance_name text unique,
  connection_status text not null default 'disconnected'
    check (connection_status in ('disconnected', 'qr_pending', 'connected', 'error')),
  daily_report_phone text,
  daily_report_hour int not null default 19 check (daily_report_hour between 0 and 23),
  system_instructions text check (length(system_instructions) <= 1500),
  is_active boolean not null default true,
  -- Confere que a mensagem veio do nosso servidor de WhatsApp; nunca é lido pelo navegador.
  webhook_secret text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Eventos do agente. "metadata" guarda só um código embaralhado do contato: nunca telefone nem texto da conversa.
create table if not exists public.clinic_agent_logs (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.partner_clinics(id) on delete cascade,
  event_type text not null,
  summary text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists clinic_agent_logs_recent on public.clinic_agent_logs (clinic_id, created_at desc);

alter table public.clinic_ai_agents enable row level security;
alter table public.clinic_agent_logs enable row level security;
revoke all on public.clinic_ai_agents, public.clinic_agent_logs from anon, authenticated;
grant select (id, clinic_id, agent_name, agent_whatsapp_phone, connection_status, daily_report_phone, daily_report_hour,
  system_instructions, is_active) on public.clinic_ai_agents to authenticated;
grant select (id, clinic_id, event_type, summary, created_at) on public.clinic_agent_logs to authenticated;
grant all on public.clinic_ai_agents, public.clinic_agent_logs to service_role;

drop policy if exists "Clinica le o proprio agente" on public.clinic_ai_agents;
create policy "Clinica le o proprio agente" on public.clinic_ai_agents
  for select to authenticated using (public.can_manage_clinic(clinic_id));
drop policy if exists "Clinica le os eventos do agente" on public.clinic_agent_logs;
create policy "Clinica le os eventos do agente" on public.clinic_agent_logs
  for select to authenticated using (public.can_manage_clinic(clinic_id));

-- A clínica ajusta o agente; o número e a conexão só mudam pelo servidor.
create or replace function public.clinic_save_agent(
  _clinic uuid, _name text, _report_phone text, _report_hour int, _instructions text, _active boolean
) returns void
language plpgsql security definer set search_path to 'public' as $$
declare
  v_name text := trim(regexp_replace(coalesce(_name, ''), '[[:cntrl:]]', ' ', 'g'));
  v_phone text := regexp_replace(coalesce(_report_phone, ''), '\D', '', 'g');
begin
  if not public.can_manage_clinic(_clinic) then raise exception 'forbidden'; end if;
  -- A IA nunca se apresenta como médico ou enfermeiro.
  if length(v_name) not between 2 and 60 or v_name ~* '^(dr|dra|doutor|doutora|enf|enfª|enfermeir[oa]|médic[oa]|medic[oa])\M' then
    raise exception 'invalid_name';
  end if;
  if v_phone <> '' and length(v_phone) not between 10 and 13 then raise exception 'invalid_phone'; end if;
  insert into public.clinic_ai_agents (clinic_id, agent_name, daily_report_phone, daily_report_hour, system_instructions, is_active)
  values (_clinic, v_name, nullif(v_phone, ''), coalesce(_report_hour, 19), nullif(left(trim(coalesce(_instructions, '')), 1500), ''), coalesce(_active, true))
  on conflict (clinic_id) do update set agent_name = excluded.agent_name, daily_report_phone = excluded.daily_report_phone,
    daily_report_hour = excluded.daily_report_hour, system_instructions = excluded.system_instructions,
    is_active = excluded.is_active, updated_at = now();
end; $$;
revoke all on function public.clinic_save_agent(uuid, text, text, int, text, boolean) from public, anon;
grant execute on function public.clinic_save_agent(uuid, text, text, int, text, boolean) to authenticated;

insert into public.clinic_ai_agents (clinic_id, agent_name)
select id, 'Clara' from public.partner_clinics where slug = '1cor-umcor-barueri-alphaville'
on conflict (clinic_id) do nothing;

update public.partner_clinics set
  short_name = '1Cor / UMCOR Barueri',
  target_neighborhoods = array['Alphaville', 'Tamboré', 'Vila São João', 'Centro de Barueri', 'Bethaville', 'Aldeia de Barueri', 'Jardim Belval', 'Jardim Silveira', 'Parque Imperial', 'Boa Vista'],
  services = services || '[{"id":"atleta","name":"Saúde do atleta"},{"id":"vacinas","name":"Vacinas e imunização"}]'::jsonb
where slug = '1cor-umcor-barueri-alphaville' and not services @> '[{"id":"vacinas"}]'::jsonb;
