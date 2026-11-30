#!/usr/bin/env bash
set -uo pipefail

source /root/pyr-migration-export/.target.env

echo "=== GRANTING STANDARD SUPABASE ROLES PERMISSIONS ON SCHEMA public ==="
psql "$TARGET_DB_URL" << 'SQL'
GRANT USAGE ON SCHEMA public TO postgres, anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO postgres, anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO postgres, anon, authenticated, service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO postgres, anon, authenticated, service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO postgres, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON ROUTINES TO postgres, anon, authenticated, service_role;

-- Reload PostgREST schema cache
NOTIFY pgrst, 'reload schema';
SQL

echo "=== RE-TESTING POSTGREST ON DOCTORS_PUBLIC ==="
sleep 2
curl -sS -H "apikey: $TARGET_SUPABASE_ANON_KEY" \
     -H "Authorization: Bearer $TARGET_SUPABASE_ANON_KEY" \
     "$TARGET_SUPABASE_URL/rest/v1/doctors_public?select=id,crm,crm_state,specialty&limit=3" | jq .
