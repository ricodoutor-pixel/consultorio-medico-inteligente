-- Ajustes jurídicos e de cadastro da rede presencial. Depende de 20261212110000. Não apaga dados; contratos antigos ficam guardados.

-- Contratante com a razão social do CNPJ.
insert into public.b2b_contracts (version, kind, title, body)
select replace(version, '-V2', '-V3'), kind, title,
  replace(body, 'PLANTA Y RAÍZ LTDA, CNPJ 30.740.319/0001-14', '30.740.319 EDILSON BEZERRA DA SILVA, nome fantasia PLANTA Y RAIZ, CNPJ 30.740.319/0001-14')
  from public.b2b_contracts where version in ('B2B-PRESENCIAL-MEDICO-V2', 'B2B-PRESENCIAL-CLINICA-V2')
on conflict (version) do nothing;
do $$ begin
  if (select count(*) from public.b2b_contracts where version like 'B2B-PRESENCIAL-%-V3' and body like '%30.740.319 EDILSON BEZERRA DA SILVA%' and body not like '%RAÍZ LTDA%') <> 2 then
    raise exception 'contract_v3_incomplete';
  end if;
end $$;
update public.b2b_contracts set active = (version like '%-V3') where version like 'B2B-PRESENCIAL-%';

-- Contato público da unidade e gestão digital como pedido separado.
alter table public.partner_clinics add column if not exists public_contact jsonb not null default '{}'::jsonb;
alter table public.partner_clinic_contacts add column if not exists wants_digital_management boolean not null default false;

update public.partner_clinics set
  unit_label = 'Primeira unidade parceira de atendimento presencial.',
  doctor_areas = 'clínica geral e medicina integrativa',
  public_contact = '{"phone":"(11) 4208-7343","whatsapp":"(11) 98015-2762","email":"recepcao@umcor.com.br","payment":"Atendimento particular (não aceita planos).","director":"Dr. Joezer Duarte Carvalho, CRM-SP 137467"}'::jsonb
where slug = '1cor-umcor-barueri-alphaville';

-- Dois exames sem preço; Holter volta a "sob consulta" até a tabela da parceria confirmar.
update public.partner_clinics c set services = (
  select jsonb_agg(case when s->>'id' = 'holter' then s - 'price' else s end order by n) from jsonb_array_elements(c.services) with ordinality x(s, n))
where slug = '1cor-umcor-barueri-alphaville';
update public.partner_clinics set services = services || '[{"id":"eco-transtoracico","name":"Ecocardiograma transtorácico"},{"id":"eco-pediatrico","name":"Ecocardiograma pediátrico"}]'::jsonb
where slug = '1cor-umcor-barueri-alphaville' and not services @> '[{"id":"eco-transtoracico"}]'::jsonb;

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
  insert into public.partner_clinic_contacts (clinic_id, cnpj, responsible_name, whatsapp, email, wants_digital_management)
  values (v_id, v_cnpj, t->>'responsible', v_phone, lower(t->>'email'),
    coalesce((_data->>'wants_digital')::boolean, false));
  perform public.b2b_sign(_version, 'clinica', v_id, auth.uid(),
    (t->>'name') || ', CNPJ ' || regexp_replace(v_cnpj, '^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$', '\1.\2.\3/\4-\5')
      || ', com endereço em ' || (t->>'address') || ', ' || (t->>'city') || '/' || (t->>'state')
      || ', representada por ' || (t->>'responsible') || ' (' || (t->>'role') || ')',
    t->>'responsible', t->>'role');
  perform public.b2b_notify_admins('Nova clínica para análise', 'Cadastro presencial em ' || (t->>'city') || '/' || (t->>'state') || '.');
  return true;
end; $$;

-- Situação do cadastro para quem enviou (mesma conta ou mesmo e-mail confirmado).
create or replace function public.my_clinic_application() returns table (name text, kyc_status text)
language sql stable security definer set search_path to 'public' as $$
  select c.name, c.kyc_status from public.partner_clinics c
    join public.partner_clinic_contacts k on k.clinic_id = c.id
   where auth.uid() is not null and (
     exists (select 1 from public.b2b_contract_acceptances a where a.clinic_id = c.id and a.user_id = auth.uid())
     or lower(k.email) = (select lower(u.email) from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null))
   order by c.created_at desc limit 1;
$$;
revoke all on function public.my_clinic_application() from public, anon;
grant execute on function public.my_clinic_application() to authenticated;
