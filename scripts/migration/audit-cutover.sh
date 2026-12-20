#!/usr/bin/env bash
set -uo pipefail
source /root/pyr-migration-export/.target.env

echo "=== 1. CRON JOBS NO BANCO NOVO ==="
psql "$TARGET_DB_URL" -At -c "select count(*) from cron.job;" 2>&1
psql "$TARGET_DB_URL" -At -c "select count(*) filter (where command ilike '%shmbwdjuddvquszwkvuq%') as apontam_antigo, count(*) filter (where command ilike '%wodtrijccrliolbsvtyk%') as apontam_novo from cron.job;" 2>&1

echo "=== 2. FUNCOES SQL COM URL ANTIGA ==="
psql "$TARGET_DB_URL" -At -c "select count(*) from pg_proc where prosrc ilike '%shmbwdjuddvquszwkvuq%';" 2>&1

echo "=== 3. EXTENSOES ==="
psql "$TARGET_DB_URL" -At -c "select extname from pg_extension where extname in ('pg_cron','pg_net','supabase_vault');" 2>&1

echo "=== 4. TRIGGERS EM auth.users ==="
psql "$TARGET_DB_URL" -At -c "select tgname from pg_trigger where tgrelid='auth.users'::regclass and not tgisinternal;" 2>&1

echo "=== 5. USUARIOS: hash de senha presente ==="
psql "$TARGET_DB_URL" -At -c "select count(*), count(encrypted_password) filter (where encrypted_password like '\$2%') from auth.users;" 2>&1

echo "=== 6. VAULT SECRETS ==="
psql "$TARGET_DB_URL" -At -c "select count(*) from vault.secrets;" 2>&1

echo "=== 7. FUNCOES EDGE (HTTP) ==="
for f in health status-public chat-brisa brisa-web-chat mp-checkout checkout-express mercadopago-webhook check-payment consultation-offer clinical-copilot doctor-scribe whatsapp-send send-transactional-email process-email-queue ot-edilson-web validate-doctor-kyc consultation-video-token prescription-download brisa-bot; do
  code=$(curl -s -o /dev/null -w "%{http_code}" -X OPTIONS "$TARGET_SUPABASE_URL/functions/v1/$f")
  echo "$f -> $code"
done
