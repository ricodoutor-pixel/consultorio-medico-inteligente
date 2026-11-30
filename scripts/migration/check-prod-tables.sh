#!/usr/bin/env bash
set -uo pipefail

source /root/pyr-migration-export/.target.env

psql "$TARGET_DB_URL" << 'SQL'
SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name LIKE '%prod%';
SQL
