#!/usr/bin/env bash
set -uo pipefail

source /root/pyr-migration-export/.target.env

echo "=== TESTING SUPABASE AUTH ADMIN API ON TARGET ==="
curl -sS -H "apikey: $TARGET_SUPABASE_SERVICE_KEY" \
     -H "Authorization: Bearer $TARGET_SUPABASE_SERVICE_KEY" \
     "$TARGET_SUPABASE_URL/auth/v1/admin/users?per_page=5" | jq '.users[] | {id, email, created_at, role}'
