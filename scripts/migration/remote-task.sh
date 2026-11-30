#!/usr/bin/env bash
set -euo pipefail

source /root/pyr-migration-export/.target.env

echo "=== CHECKING TARGET DATABASE (wodtrijccrliolbsvtyk) ==="
psql "$TARGET_DB_URL" << 'SQL'
SELECT count(*) AS public_tables FROM information_schema.tables WHERE table_schema = 'public';
SELECT count(*) AS auth_users FROM auth.users;
SQL

echo "=== CHECKING BACKUP FILE INTEGRITY ==="
pg_restore -l /root/pyr-migration-export/consultorio-medico-inteligente_261129.backup | head -n 20
