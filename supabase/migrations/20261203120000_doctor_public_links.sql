-- Instagram e site do médico (03/12/2026, autorizado pelo Dr. Edilson): usados no "sameAs" do Google.
-- Só acréscimos: duas colunas em doctors e em doctors_public, e um gatilho NOVO que copia os links
-- para o catálogo público (o gatilho de sincronização existente não é alterado).

alter table public.doctors add column if not exists instagram_url text;
alter table public.doctors add column if not exists website_url text;
alter table public.doctors_public add column if not exists instagram_url text;
alter table public.doctors_public add column if not exists website_url text;

-- Só endereço https completo, sem espaços, até 300 caracteres (vazio = não informado).
-- (A primeira versão desta regra usava {4,300}, acima do limite do Postgres; corrigida no mesmo dia, colunas ainda vazias.)
alter table public.doctors drop constraint if exists doctors_instagram_url_https;
alter table public.doctors drop constraint if exists doctors_website_url_https;
alter table public.doctors add constraint doctors_instagram_url_https
  check (instagram_url is null or (instagram_url ~ '^https://[^[:space:]"<>]+$' and char_length(instagram_url) <= 300));
alter table public.doctors add constraint doctors_website_url_https
  check (website_url is null or (website_url ~ '^https://[^[:space:]"<>]+$' and char_length(website_url) <= 300));

create or replace function public.sync_doctor_public_links()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  update public.doctors_public
     set instagram_url = new.instagram_url,
         website_url = new.website_url
   where id = new.id
     and (instagram_url is distinct from new.instagram_url or website_url is distinct from new.website_url);
  return new;
end;
$$;

-- "zz" no nome: roda depois de trg_sync_doctors_public_catalog (ordem alfabética), quando a linha pública já existe.
drop trigger if exists trg_zz_sync_doctor_public_links on public.doctors;
create trigger trg_zz_sync_doctor_public_links
after insert or update of instagram_url, website_url on public.doctors
for each row execute function public.sync_doctor_public_links();

-- Leitura pública dos links no catálogo (mesma regra das demais colunas públicas).
grant select (instagram_url, website_url) on public.doctors_public to anon, authenticated;
