#!/usr/bin/env bash
set -uo pipefail

source /root/pyr-migration-export/.target.env

psql "$TARGET_DB_URL" << 'SQL'
SELECT 
  pid, 
  state, 
  wait_event_type, 
  wait_event, 
  now() - query_start AS duration,
  substring(query from 1 for 100) AS current_query
FROM pg_stat_activity 
WHERE usename LIKE 'postgres%' 
  AND pid != pg_backend_pid();
SQL
