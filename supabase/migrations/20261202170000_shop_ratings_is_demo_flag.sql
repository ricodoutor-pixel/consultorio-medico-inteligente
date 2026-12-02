-- 02/12/2026 — Notas de produtos e lojas não vieram de clientes reais (não existe tabela de avaliações de produtos).
-- Aditiva: marca, não apaga. Os valores ficam guardados; o site não os exibe.

alter table public.vendor_products add column if not exists rating_is_demo boolean not null default false;
alter table public.vendors add column if not exists rating_is_demo boolean not null default false;

comment on column public.vendor_products.rating_is_demo is 'true = rating/review_count de demonstração; não exibir nem enviar ao Google.';
comment on column public.vendors.rating_is_demo is 'true = rating de demonstração; não exibir nem enviar ao Google.';

update public.vendor_products set rating_is_demo = true where rating_is_demo = false and (rating is not null or coalesce(review_count, 0) > 0);
update public.vendors set rating_is_demo = true where rating_is_demo = false and rating is not null;
