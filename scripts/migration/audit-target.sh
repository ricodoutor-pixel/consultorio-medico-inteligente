#!/usr/bin/env bash
set -uo pipefail

source /root/pyr-migration-export/.target.env

echo "=== AUDIT: POPULATED PUBLIC TABLES IN TARGET ==="
psql "$TARGET_DB_URL" << 'SQL'
SELECT 
    schemaname, 
    relname AS table_name, 
    n_live_tup AS estimated_rows
FROM pg_stat_user_tables
WHERE schemaname = 'public' AND n_live_tup > 0
ORDER BY n_live_tup DESC;

SELECT 'doctors' AS entity, count(*) AS count FROM public.doctors;
SELECT 'profiles' AS entity, count(*) AS count FROM public.profiles;
SELECT 'user_roles' AS entity, count(*) AS count FROM public.user_roles;
SELECT 'appointments' AS entity, count(*) AS count FROM public.appointments;
SELECT 'prescriptions' AS entity, count(*) AS count FROM public.prescriptions;
SELECT 'doctor_schedules' AS entity, count(*) AS count FROM public.doctor_schedules;
SELECT 'auth.users' AS entity, count(*) AS count FROM auth.users;
SELECT 'auth.identities' AS entity, count(*) AS count FROM auth.identities;
SQL
