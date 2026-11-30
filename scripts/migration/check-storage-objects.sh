#!/usr/bin/env bash
set -uo pipefail

echo "=== EXTRACTING storage.objects FROM BACKUP ==="
pg_restore --data-only --table=objects --schema=storage /root/pyr-migration-export/consultorio-medico-inteligente_261129.backup -f /root/pyr-migration-export/storage_objects.sql || true
echo "Lines in storage_objects: $(wc -l < /root/pyr-migration-export/storage_objects.sql 2>/dev/null || echo 0)"

head -n 25 /root/pyr-migration-export/storage_objects.sql 2>/dev/null || true
