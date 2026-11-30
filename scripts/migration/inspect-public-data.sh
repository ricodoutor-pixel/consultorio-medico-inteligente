#!/usr/bin/env bash
set -euo pipefail

echo "=== PUBLIC DATA HEADER ==="
head -n 35 /root/pyr-migration-export/public_data.sql

echo "=== SAMPLE COPY COMMANDS ==="
grep "^COPY public\." /root/pyr-migration-export/public_data.sql | head -n 25
