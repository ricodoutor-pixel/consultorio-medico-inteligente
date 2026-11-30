#!/usr/bin/env bash
set -uo pipefail

source /root/pyr-migration-export/.target.env

echo "=== APPLYING PUBLIC SCHEMA DDL (CREATING MISSING TABLES & FUNCTIONS) ==="
# Filter out \restrict lines that older psql might stumble on
grep -vE '^\\restrict' /root/pyr-migration-export/public_schema.sql > /root/pyr-migration-export/public_schema_clean.sql

psql "$TARGET_DB_URL" -f /root/pyr-migration-export/public_schema_clean.sql 2>&1 | grep -v 'already exists' | grep -E 'CREATE|ERROR|ALTER' | head -n 30 || true

echo "=== CHECKING TARGET TABLES COUNT NOW ==="
psql "$TARGET_DB_URL" -t -A -c "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE';"
