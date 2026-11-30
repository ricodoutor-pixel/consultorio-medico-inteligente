#!/usr/bin/env bash
set -uo pipefail

source /root/pyr-migration-export/.target.env

echo "=== TESTING PRODUCTS TABLE ==="
curl -sS -H "apikey: $TARGET_SUPABASE_ANON_KEY" \
     -H "Authorization: Bearer $TARGET_SUPABASE_ANON_KEY" \
     "$TARGET_SUPABASE_URL/rest/v1/products?select=id,name,price&limit=3" | jq .

echo "=== TESTING CLINIC INFO & COUNTERS ==="
curl -sS -H "apikey: $TARGET_SUPABASE_ANON_KEY" \
     -H "Authorization: Bearer $TARGET_SUPABASE_ANON_KEY" \
     "$TARGET_SUPABASE_URL/rest/v1/site_counters?select=*&limit=3" | jq .
