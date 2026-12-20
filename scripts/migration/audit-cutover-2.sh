#!/usr/bin/env bash
set -uo pipefail
source /root/pyr-migration-export/.target.env

echo "=== FUNCOES COM URL ANTIGA ==="
psql "$TARGET_DB_URL" -At -c "select proname from pg_proc where prosrc ilike '%shmbwdjuddvquszwkvuq%';"

echo "=== CRON JOBS (nome | schedule | usa vault? | url) ==="
psql "$TARGET_DB_URL" -At -c "select jobname, schedule, (command ilike '%vault%') as vault, substring(command from 'https://[a-z0-9]+\.supabase\.co') as url from cron.job order by jobname;"

echo "=== FUNCOES handle_new_user / similares ==="
psql "$TARGET_DB_URL" -At -c "select proname from pg_proc where pronamespace='public'::regnamespace and (proname ilike '%new_user%' or proname ilike 'handle_new%') ;"

echo "=== TRIGGER EM auth.users NO BACKUP ==="
pg_restore --schema-only -t users -n auth /root/pyr-migration-export/consultorio-medico-inteligente_261129.backup -f - 2>/dev/null | grep -i -E "CREATE TRIGGER" 
echo "=== TRIGGERS auth no backup (lista) ==="
pg_restore -l /root/pyr-migration-export/consultorio-medico-inteligente_261129.backup | grep -i "TRIGGER auth" 

echo "=== PROFILES x USERS ==="
psql "$TARGET_DB_URL" -At -c "select (select count(*) from auth.users), (select count(*) from public.profiles), (select count(*) from public.user_roles);"
