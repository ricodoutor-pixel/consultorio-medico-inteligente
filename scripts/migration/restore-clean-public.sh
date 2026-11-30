#!/usr/bin/env bash
set -uo pipefail

source /root/pyr-migration-export/.target.env

echo "=== STEP 1: DROPPING AND RECREATING SCHEMA public ==="
psql "$TARGET_DB_URL" << 'SQL'
DROP SCHEMA IF EXISTS public CASCADE;
CREATE SCHEMA public;
GRANT ALL ON SCHEMA public TO postgres;
GRANT ALL ON SCHEMA public TO anon;
GRANT ALL ON SCHEMA public TO authenticated;
GRANT ALL ON SCHEMA public TO service_role;
GRANT ALL ON SCHEMA public TO public;
SQL

echo "=== STEP 2: RUNNING pg_restore FOR SCHEMA public ==="
pg_restore \
  --no-owner \
  --no-privileges \
  --schema=public \
  -d "$TARGET_DB_URL" \
  /root/pyr-migration-export/consultorio-medico-inteligente_261129.backup 2>&1 | grep -v 'already exists' | tail -n 35 || true

echo "=== STEP 3: VERIFYING COUNTS IN TARGET ==="
psql "$TARGET_DB_URL" << 'SQL'
SELECT 'doctors' AS entity, count(*) AS count FROM public.doctors
UNION ALL
SELECT 'profiles', count(*) FROM public.profiles
UNION ALL
SELECT 'user_roles', count(*) FROM public.user_roles
UNION ALL
SELECT 'appointments', count(*) FROM public.appointments
UNION ALL
SELECT 'prescriptions', count(*) FROM public.prescriptions
UNION ALL
SELECT 'auth.users', count(*) FROM auth.users;

SELECT count(*) AS total_public_tables FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE';
SQL
