#!/usr/bin/env bash
set -euo pipefail

source /root/pyr-migration-export/.target.env

# Get tables in target database
psql "$TARGET_DB_URL" -t -A -c "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE';" | sort > /root/pyr-migration-export/target_tables.txt

# Get tables in public_data.sql
grep "^COPY public\." /root/pyr-migration-export/public_data.sql | awk '{print $2}' | sed 's/public\.//' | sort -u > /root/pyr-migration-export/dump_tables.txt

echo "=== TABLES IN DUMP: $(wc -l < /root/pyr-migration-export/dump_tables.txt) ==="
echo "=== TABLES IN TARGET: $(wc -l < /root/pyr-migration-export/target_tables.txt) ==="

echo "=== TABLES MISSING IN TARGET ==="
comm -23 /root/pyr-migration-export/dump_tables.txt /root/pyr-migration-export/target_tables.txt > /root/pyr-migration-export/missing_tables.txt
echo "Count missing: $(wc -l < /root/pyr-migration-export/missing_tables.txt)"
cat /root/pyr-migration-export/missing_tables.txt
