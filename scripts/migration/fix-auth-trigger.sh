#!/usr/bin/env bash
set -uo pipefail
source /root/pyr-migration-export/.target.env

echo "=== DEFINICAO ORIGINAL DO TRIGGER ==="
pg_restore --schema-only -n auth -t users /root/pyr-migration-export/consultorio-medico-inteligente_261129.backup -f /tmp/auth_users_schema.sql 2>&1 | head -3
pg_restore --schema-only /root/pyr-migration-export/consultorio-medico-inteligente_261129.backup -f /tmp/full_schema.sql 2>&1 | head -3
grep -n -B1 -A2 "on_auth_user_created" /tmp/full_schema.sql | head -30

echo "=== CRIANDO TRIGGER ==="
psql "$TARGET_DB_URL" -v ON_ERROR_STOP=1 -c "DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users; CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();" 2>&1

echo "=== VERIFICA ==="
psql "$TARGET_DB_URL" -At -c "select tgname, tgenabled from pg_trigger where tgrelid='auth.users'::regclass and not tgisinternal;"
