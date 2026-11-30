#!/usr/bin/env bash
set -uo pipefail

source /root/pyr-migration-export/.target.env

echo "=== DOCTORS PUBLIC COUNT ==="
curl -s -I -H "apikey: $TARGET_SUPABASE_ANON_KEY" \
  -H "Range-Unit: items" \
  -H "Prefer: count=exact" \
  "$TARGET_SUPABASE_URL/rest/v1/doctors_public" | grep -i "content-range"

echo "=== SAMPLE DOCTORS PUBLIC ==="
curl -s -H "apikey: $TARGET_SUPABASE_ANON_KEY" \
  "$TARGET_SUPABASE_URL/rest/v1/doctors_public?limit=3" | jq .
