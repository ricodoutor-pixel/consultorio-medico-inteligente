-- 02/12/2026 — Avaliações de demonstração: marcar, nunca apagar (decisão do Dr. Edilson).
-- Aditiva: novo campo is_demo (padrão false). Nenhuma linha é apagada.

alter table public.consultation_ratings add column if not exists is_demo boolean not null default false;
alter table public.avaliacoes_orientacao add column if not exists is_demo boolean not null default false;

comment on column public.consultation_ratings.is_demo is 'true = avaliação que não veio de paciente real; não aparece em páginas públicas nem para o Google.';
comment on column public.avaliacoes_orientacao.is_demo is 'true = avaliação que não veio de paciente real (ex.: testes de QA); não entra em médias públicas.';

-- Marca as avaliações da conta usada nos testes de QA da Orientação (comentários "Teste ... de QA").
update public.avaliacoes_orientacao
   set is_demo = true
 where is_demo = false
   and user_id in (
     select user_id from public.avaliacoes_orientacao
      where comment ~* 'teste.*\mqa\M'
   );

-- Notas públicas dos médicos: só consultas pagas, avaliadas pelo próprio paciente, sem as marcadas.
create or replace function public.doctor_public_ratings()
returns table(doctor_id uuid, rating_avg numeric, rating_count integer)
language sql
stable security definer
set search_path to 'public'
as $function$
  select r.professional_id as doctor_id,
         round(avg(r.stars)::numeric, 1) as rating_avg,
         count(*)::integer as rating_count
  from public.consultation_ratings r
  join public.appointments a
    on a.id = r.consultation_id
   and a.patient_id = r.patient_id
   and a.doctor_id = r.professional_id
   and a.payment_status = 'paid'
  where r.stars between 1 and 5
    and not r.is_demo
  group by r.professional_id
  having count(*) >= 5
$function$;
