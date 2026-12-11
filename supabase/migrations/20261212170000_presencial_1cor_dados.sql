-- 1Cor (10/12/2026, dados confirmados pelo Dr. Edilson): valores, preparo dos exames, sábado e segunda unidade.
-- Só acrescenta: nenhum dado é apagado e a agenda de consultas não muda.
alter table public.partner_clinics
  add column if not exists exam_times time[],
  add column if not exists exam_times_saturday time[] not null default '{}',
  add column if not exists page jsonb not null default '{}'::jsonb;
comment on column public.partner_clinics.exam_times is 'Inícios dos exames de segunda a sexta; vazio = usa slot_hours.';
comment on column public.partner_clinics.page is 'Conteúdo da página pública: unidades, fotos, destaques, perguntas.';

update public.partner_clinics c set
  services = (select jsonb_agg(s || coalesce($p${"ecg":{"prep":["Sem preparo especial. Chegue 15 minutos antes."]},"eco-transtoracico":{"price":250,"kind":"exame","name":"Ecocardiograma transtorácico com Doppler colorido","prep":["Sem preparo especial. Chegue 15 minutos antes."]},"eco-pediatrico":{"prep":["Sem preparo especial. Chegue 15 minutos antes."]},"mapa":{"prep":["Tome banho antes: não é possível tomar banho com o aparelho.","Não pratique atividade física nas 24 horas antes nem durante o uso.","Use roupa confortável, de manga curta e larga.","Homens: camisa abotoada na frente. Mulheres: evite vestido; prefira saia ou calça com blusa."]},"holter":{"price":175,"prep":["Tome banho antes: não é possível tomar banho com o aparelho.","Evite café, chá verde, refrigerante e bebida alcoólica.","Não use creme ou pomada no peito.","Homens com muitos pelos no peito: depile a região.","Quem usa marca-passo: traga a carteirinha do aparelho."]},"ergometrico":{"prep":["Não venha em jejum. De manhã: suco, leite, bolacha ou pão. À tarde: almoço leve.","No dia, até o exame: sem café, chá, refrigerante, muito açúcar, álcool e cigarro.","Use roupa confortável e tênis. Mulheres: sutiã firme ou top. Cabelo preso.","Traga toalha de rosto, exames anteriores (teste e ECG) e a lista dos remédios dos últimos 5 dias.","Não suspenda remédios sem orientação médica.","Remarque se tiver febre, gripe, infecção, diarreia ou problema ortopédico que impeça caminhar.","Limite do aparelho: 120 kg."]},"ergoespirometria":{"prep":["Não venha em jejum: faça uma refeição leve.","Nas 24 horas antes: sem atividade física, álcool e cigarro. Durma bem na véspera.","Sem cafeína nas 2 horas antes.","Não use creme, pomada ou óleo no peito. Homens com muitos pelos no peito: depile.","Não use esmalte nas unhas."]},"reabilitacao":{"price":3060,"name":"Programa de reabilitação cardíaca"}}$p$::jsonb -> (s->>'id'), '{}'::jsonb) order by n) from jsonb_array_elements(c.services) with ordinality t(s, n)),
  page = c.page || $p${"units":[{"name":"Unidade Barueri (exames)","address":"Av. Henriqueta Mendes Guerra, 616 – Vila São João, Barueri – SP, 06402-215","note":"Ao lado da estação Barueri da CPTM. Os exames são feitos aqui."},{"name":"Unidade Alphaville (consultório)","address":"Alameda Madeira, 258 – Sala 308, Alphaville, Barueri – SP, 06454-010"}],"prep_note":"Fonte: orientações da 1Cor. Em caso de dúvida, fale com a clínica: (11) 4208-7343."}$p$::jsonb,
  exam_times = '{08:30,09:00,10:00,11:00,13:00,14:00,15:00,16:00}',
  exam_times_saturday = '{08:30,09:00,10:00,11:00,12:00}'
 where c.slug = '1cor-umcor-barueri-alphaville';

-- Consulta: como antes. Exame: horários próprios, com sábado quando a clínica abre.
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
               or (b.status = 'pending_payment' and b.created_at > now() - interval '40 minutes')))
   order by t.ts;
$$;
