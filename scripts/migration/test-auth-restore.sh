#!/usr/bin/env bash
set -euo pipefail

source /root/pyr-migration-export/.target.env

echo "=== PREPARING AUTH RESTORE SCRIPT ==="
cat << 'PRE' > /root/pyr-migration-export/do_auth_restore.sql
BEGIN;
ALTER TABLE auth.users DISABLE TRIGGER ALL;
ALTER TABLE auth.identities DISABLE TRIGGER ALL;
PRE

# Strip comments, SET, and \restrict from auth_users.sql and auth_identities.sql
grep -vE '^\\restrict|^SET |^--|^SELECT pg_catalog' /root/pyr-migration-export/auth_users.sql >> /root/pyr-migration-export/do_auth_restore.sql
grep -vE '^\\restrict|^SET |^--|^SELECT pg_catalog' /root/pyr-migration-export/auth_identities.sql >> /root/pyr-migration-export/do_auth_restore.sql

cat << 'POST' >> /root/pyr-migration-export/do_auth_restore.sql
ALTER TABLE auth.users ENABLE TRIGGER ALL;
ALTER TABLE auth.identities ENABLE TRIGGER ALL;
COMMIT;
POST

echo "=== EXECUTING AUTH RESTORE (TEST TRANSACTION) ==="
psql "$TARGET_DB_URL" -f /root/pyr-migration-export/do_auth_restore.sql

echo "=== VERIFYING AUTH USERS COUNT IN TARGET ==="
psql "$TARGET_DB_URL" -c "SELECT count(*) AS total_auth_users FROM auth.users;" -c "SELECT email, created_at FROM auth.users ORDER BY created_at LIMIT 5;"
