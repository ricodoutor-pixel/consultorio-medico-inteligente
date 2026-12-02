-- 02/12/2026 — somente aditiva.
-- O cadastro (src/pages/Cadastro.tsx) grava o aceite do TCLE com o campo "hash" (SHA-256 do aceite),
-- mas a coluna não existia: o insert falhava em silêncio e nenhum termo era gravado desde 13/10/2026.
alter table public.tcle_consents add column if not exists hash text;
