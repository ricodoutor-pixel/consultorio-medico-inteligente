#!/usr/bin/env bash
set -euo pipefail

source /root/pyr-migration-export/.target.env

echo "=== PREPARING REPLICA-MODE AUTH RESTORE SCRIPT ==="
cat << 'PRE' > /root/pyr-migration-export/do_auth_restore.sql
SET session_replication_role = 'replica';
PRE

# Extract COPY auth.users block only
sed -n '/^COPY auth\.users /,/\\\./p' /root/pyr-migration-export/auth_users.sql >> /root/pyr-migration-export/do_auth_restore.sql

# Extract COPY auth.identities block only
sed -n '/^COPY auth\.identities /,/\\\./p' /root/pyr-migration-export/auth_identities.sql >> /root/pyr-migration-export/do_auth_restore.sql

cat << 'POST' >> /root/pyr-migration-export/do_auth_restore.sql
SET session_replication_role = 'origin';
POST

echo "=== EXECUTING AUTH RESTORE (WITH REPLICA ROLE) ==="
psql "$TARGET_DB_URL" -f /root/pyr-migration-export/do_auth_restore.sql

echo "=== VERIFYING AUTH USERS AND IDENTITIES IN TARGET ==="
psql "$TARGET_DB_URL" << 'SQL'
SELECT count(*) AS total_auth_users FROM auth.users;
SELECT count(*) AS total_auth_identities FROM auth.identities;
SELECT email, substring(encrypted_password, 1, 10) as pass_prefix, created_at FROM auth.users ORDER BY created_at LIMIT 5;
SQL
