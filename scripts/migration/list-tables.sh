#!/usr/bin/env bash
set -uo pipefail

echo "=== PUBLIC TABLES IN BACKUP ==="
pg_restore -l /root/pyr-migration-export/consultorio-medico-inteligente_261129.backup | grep "TABLE DATA public" | awk '{print $7}' | sort -u > /root/pyr-migration-export/backup_public_tables.txt
echo "Total public tables with data in backup: $(wc -l < /root/pyr-migration-export/backup_public_tables.txt)"

echo "=== FIRST 30 PUBLIC TABLES ==="
head -n 30 /root/pyr-migration-export/backup_public_tables.txt
