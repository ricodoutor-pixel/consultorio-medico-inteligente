#!/usr/bin/env bash
set -uo pipefail

source /root/pyr-migration-export/.target.env

echo "=== CHECKING storage.objects PERMISSIONS ==="
psql "$TARGET_DB_URL" << 'SQL'
SELECT grantee, privilege_type 
FROM information_schema.role_table_grants 
WHERE table_schema = 'storage' AND table_name = 'objects' AND grantee = 'postgres';

SELECT count(*) FROM storage.objects;
SQL
