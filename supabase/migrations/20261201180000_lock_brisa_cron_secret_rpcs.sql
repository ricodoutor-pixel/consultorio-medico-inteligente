-- O segredo das rotinas (BRISA_CEO_SECRET_KEY no Vault) só pode ser lido ou trocado
-- pelo servidor. Antes, anon/authenticated podiam executar estas funções pela API pública.
-- Aplicado no projeto oficial em 01/12/2026 antes de gravar o segredo no Vault.
revoke execute on function public.private_get_brisa_cron_secret() from public, anon, authenticated;
revoke execute on function public.sync_brisa_vault_secret(text) from public, anon, authenticated;
grant execute on function public.private_get_brisa_cron_secret() to service_role;
grant execute on function public.sync_brisa_vault_secret(text) to service_role;
