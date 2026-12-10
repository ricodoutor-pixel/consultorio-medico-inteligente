-- Contrato do médico V4: 60/20/20, sem taxa de saque. Versões anteriores ficam guardadas. Não apaga dados.
insert into public.b2b_contracts (version, kind, title, body)
select 'B2B-PRESENCIAL-MEDICO-V4', kind, title,
  replace(body, 'Nenhuma outra taxa da PLATAFORMA incide sobre esses atendimentos.', 'Nenhuma outra taxa da PLATAFORMA incide sobre esses atendimentos, inclusive taxa de cadastro ou de saque.')
  from public.b2b_contracts where version = 'B2B-PRESENCIAL-MEDICO-V3'
on conflict (version) do nothing;
do $$ begin
  if not exists (select 1 from public.b2b_contracts where version = 'B2B-PRESENCIAL-MEDICO-V4' and body like '%taxa de cadastro ou de saque%' and body like '%60% para%') then
    raise exception 'contract_v4_incomplete';
  end if;
end $$;
update public.b2b_contracts set active = (version = 'B2B-PRESENCIAL-MEDICO-V4') where version like 'B2B-PRESENCIAL-MEDICO-%';

-- Pedido de teste: continua guardado, mas fora do faturamento. Quem cria o pedido não consegue marcar; só o administrador, depois.
alter table public.orientacao_tecnica_orders add column if not exists is_test boolean not null default false;
create or replace function public.ot_order_is_test_guard() returns trigger
language plpgsql set search_path to 'public' as $$
begin
  if current_user in ('anon', 'authenticated') then new.is_test := false; end if;
  return new;
end; $$;
drop trigger if exists ot_order_is_test_guard on public.orientacao_tecnica_orders;
create trigger ot_order_is_test_guard before insert on public.orientacao_tecnica_orders
  for each row execute function public.ot_order_is_test_guard();

CREATE OR REPLACE FUNCTION public.public_platform_stats()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  WITH months AS (
    SELECT generate_series(
      date_trunc('month', (now() AT TIME ZONE 'America/Sao_Paulo')) - interval '23 months',
      date_trunc('month', (now() AT TIME ZONE 'America/Sao_Paulo')),
      interval '1 month'
    )::date AS m
  ),
  signups AS (
    SELECT date_trunc('month', p.created_at AT TIME ZONE 'America/Sao_Paulo')::date AS m, count(*)::int AS n
    FROM public.profiles p
    GROUP BY 1
  ),
  consults AS (
    SELECT date_trunc('month', a.created_at AT TIME ZONE 'America/Sao_Paulo')::date AS m,
           count(*)::int AS n, COALESCE(sum(a.amount), 0)::numeric AS brl
    FROM public.appointments a
    WHERE a.payment_status = 'paid'
    GROUP BY 1
  ),
  ot AS (
    SELECT date_trunc('month', o.paid_at AT TIME ZONE 'America/Sao_Paulo')::date AS m,
           count(*)::int AS n, COALESCE(sum(COALESCE(o.amount_brl, o.amount)), 0)::numeric AS brl
    FROM public.orientacao_tecnica_orders o
    WHERE o.paid_at IS NOT NULL AND NOT o.is_test
    GROUP BY 1
  ),
  brisa AS (
    SELECT date_trunc('month', b.created_at AT TIME ZONE 'America/Sao_Paulo')::date AS m,
           count(*)::int AS n, COALESCE(sum(b.amount), 0)::numeric AS brl
    FROM public.brisa_orientacao_payments b
    WHERE b.status = 'approved'
    GROUP BY 1
  )
  SELECT jsonb_build_object(
    'generated_at', now(),
    'users_total', (SELECT count(*) FROM public.profiles),
    'doctors_total', (SELECT count(*) FROM public.doctors_public),
    'consultations_paid', (SELECT COALESCE(sum(n), 0) FROM consults),
    'orientations_paid', (SELECT COALESCE(sum(n), 0) FROM ot) + (SELECT COALESCE(sum(n), 0) FROM brisa),
    'revenue_brl', (SELECT COALESCE(sum(brl), 0) FROM consults) + (SELECT COALESCE(sum(brl), 0) FROM ot) + (SELECT COALESCE(sum(brl), 0) FROM brisa),
    'monthly', (
      SELECT jsonb_agg(jsonb_build_object(
        'month', to_char(mo.m, 'YYYY-MM'),
        'signups', COALESCE(s.n, 0),
        'services', COALESCE(c.n, 0) + COALESCE(o.n, 0) + COALESCE(b.n, 0),
        'revenue_brl', COALESCE(c.brl, 0) + COALESCE(o.brl, 0) + COALESCE(b.brl, 0)
      ) ORDER BY mo.m)
      FROM months mo
      LEFT JOIN signups s ON s.m = mo.m
      LEFT JOIN consults c ON c.m = mo.m
      LEFT JOIN ot o ON o.m = mo.m
      LEFT JOIN brisa b ON b.m = mo.m
    ),
    'users_before_window', (
      SELECT count(*) FROM public.profiles p
      WHERE p.created_at < (date_trunc('month', (now() AT TIME ZONE 'America/Sao_Paulo')) - interval '23 months') AT TIME ZONE 'America/Sao_Paulo'
    )
  );
$function$;
