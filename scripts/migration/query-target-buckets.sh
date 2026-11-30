#!/usr/bin/env bash
set -uo pipefail

source /root/pyr-migration-export/.target.env
echo "=== TARGET BUCKETS ==="
psql "$TARGET_DB_URL" -c "SELECT id, name, public FROM storage.buckets ORDER BY id;"
echo "=== TARGET STORAGE OBJECTS ROW COUNT ==="
psql "$TARGET_DB_URL" -c "SELECT bucket_id, count(*) FROM storage.objects GROUP BY bucket_id ORDER BY bucket_id;"

