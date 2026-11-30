#!/usr/bin/env bash
set -uo pipefail

source /root/pyr-migration-export/.target.env

echo "=== TESTING POSTGREST API ON DOCTORS (ANON KEY) ==="
curl -sS -H "apikey: $TARGET_SUPABASE_ANON_KEY" \
     -H "Authorization: Bearer $TARGET_SUPABASE_ANON_KEY" \
     "$TARGET_SUPABASE_URL/rest/v1/doctors?select=id,crm,crm_state,specialty,rating&limit=5" | jq .

echo "=== TESTING POSTGREST API ON DOCTORS_PUBLIC VIEW (ANON KEY) ==="
curl -sS -H "apikey: $TARGET_SUPABASE_ANON_KEY" \
     -H "Authorization: Bearer $TARGET_SUPABASE_ANON_KEY" \
     "$TARGET_SUPABASE_URL/rest/v1/doctors_public?select=id,crm,crm_state,specialty&limit=5" | jq .
