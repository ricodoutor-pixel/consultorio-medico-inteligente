#!/usr/bin/env bash
set -uo pipefail
source /root/pyr-migration-export/.target.env

echo "=== TOKEN DE GESTAO DISPONIVEL? (apenas nomes) ==="
env | grep -o -E "^(SUPABASE_ACCESS_TOKEN|SB_ACCESS_TOKEN)=" || echo "nenhum no ambiente"
grep -o -E "^[A-Z_]*(ACCESS_TOKEN|MGMT)[A-Z_]*=" /root/pyr-migration-export/.target.env /opt/plantayraiz/.env 2>/dev/null || echo "nenhum nos arquivos .env"

echo "=== ORIGINAL: usuarios confirmados ==="
psql "$TARGET_DB_URL" -At -c "select count(*) filter (where email_confirmed_at is not null), count(*) from auth.users;"

echo "=== POLITICAS storage: backup (CREATE POLICY) ==="
grep -c "^CREATE POLICY .* ON storage\." /tmp/full_schema.sql
grep "^CREATE POLICY .* ON storage\." /tmp/full_schema.sql | sed -E 's/CREATE POLICY "([^"]+)".*/\1/' | sort > /tmp/pol_backup.txt
psql "$TARGET_DB_URL" -At -c "select policyname from pg_policies where schemaname='storage' order by 1;" | sort > /tmp/pol_target.txt
echo "no backup:"; wc -l < /tmp/pol_backup.txt
echo "no destino:"; wc -l < /tmp/pol_target.txt
echo "FALTAM no destino:"; comm -23 /tmp/pol_backup.txt /tmp/pol_target.txt

echo "=== CONFIG AUTH PUBLICA DO NOVO PROJETO ==="
curl -sS "$TARGET_SUPABASE_URL/auth/v1/settings" -H "apikey: $TARGET_SUPABASE_ANON_KEY" | jq -c '{mailer_autoconfirm: .mailer_autoconfirm, disable_signup, external_email: .external.email, external_google: .external.google}'
