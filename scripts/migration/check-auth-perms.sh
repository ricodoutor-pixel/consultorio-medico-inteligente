#!/usr/bin/env bash
set -euo pipefail

source /root/pyr-migration-export/.target.env

echo "=== TESTING DIRECT COPY INTO auth.users ==="
psql "$TARGET_DB_URL" << 'SQL'
-- Check permissions on auth.users
SELECT grantee, privilege_type 
FROM information_schema.role_table_grants 
WHERE table_schema = 'auth' AND table_name = 'users' AND grantee = 'postgres';

-- Check triggers on auth.users
SELECT tgname, tgenabled, relname 
FROM pg_trigger t 
JOIN pg_class c ON c.oid = t.tgrelid 
JOIN pg_namespace n ON n.oid = c.relnamespace 
WHERE n.nspname = 'auth' AND c.relname = 'users';
SQL
