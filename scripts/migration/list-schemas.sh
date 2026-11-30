#!/usr/bin/env bash
set -uo pipefail

echo "=== SCHEMAS WITH DATA IN BACKUP ==="
pg_restore -l /root/pyr-migration-export/consultorio-medico-inteligente_261129.backup | grep "TABLE DATA" | awk '{print $6}' | sort -u
