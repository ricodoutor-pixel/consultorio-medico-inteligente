#!/usr/bin/env bash
set -uo pipefail

source /root/pyr-migration-export/.target.env
psql "$TARGET_DB_URL" -c "SELECT column_name, data_type, is_generated FROM information_schema.columns WHERE table_schema = 'storage' AND table_name = 'objects' ORDER BY ordinal_position;"
