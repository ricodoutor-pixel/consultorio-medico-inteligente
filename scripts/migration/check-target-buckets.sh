#!/usr/bin/env bash
set -uo pipefail

source /root/pyr-migration-export/.target.env

echo "=== STORAGE BUCKETS IN TARGET ==="
psql "$TARGET_DB_URL" << 'SQL'
SELECT id, name, public, file_size_limit FROM storage.buckets ORDER BY id;
SQL
