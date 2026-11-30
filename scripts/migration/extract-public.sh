#!/usr/bin/env bash
set -euo pipefail

source /root/pyr-migration-export/.target.env

echo "=== EXTRACTING PUBLIC SCHEMA DDL FROM BACKUP ==="
pg_restore --schema-only --schema=public /root/pyr-migration-export/consultorio-medico-inteligente_261129.backup -f /root/pyr-migration-export/public_schema.sql
echo "public_schema.sql size: $(ls -lh /root/pyr-migration-export/public_schema.sql | awk '{print $5}')"

echo "=== EXTRACTING PUBLIC DATA FROM BACKUP ==="
pg_restore --data-only --schema=public /root/pyr-migration-export/consultorio-medico-inteligente_261129.backup -f /root/pyr-migration-export/public_data.sql
echo "public_data.sql size: $(ls -lh /root/pyr-migration-export/public_data.sql | awk '{print $5}')"
