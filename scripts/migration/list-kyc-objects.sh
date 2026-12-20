#!/usr/bin/env bash
set -uo pipefail
source /root/pyr-migration-export/.target.env

echo "=== 10 OBJECTS FROM doctor-kyc-documents IN DB ==="
psql "$TARGET_DB_URL" -c "SELECT id, name, created_at, (metadata->>'size') as size FROM storage.objects WHERE bucket_id='doctor-kyc-documents' LIMIT 10;"

echo "=== TOTAL OBJECTS IN STORAGE TABLE ==="
psql "$TARGET_DB_URL" -c "SELECT bucket_id, count(*) FROM storage.objects GROUP BY bucket_id;"
