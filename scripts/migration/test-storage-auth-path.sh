#!/usr/bin/env bash
set -uo pipefail
source /root/pyr-migration-export/.target.env

echo "=== 1. TEST VIA /storage/v1/object/authenticated/ ==="
curl -sS -i -H "apikey: $TARGET_SUPABASE_SERVICE_KEY" \
     -H "Authorization: Bearer $TARGET_SUPABASE_SERVICE_KEY" \
     "$TARGET_SUPABASE_URL/storage/v1/object/authenticated/doctor-kyc-documents/d878fcea-84d9-46db-a828-2347328e9c48/crm_front.jpg" | head -n 12

echo "=== 2. TEST VIA SIGNED URL POST ==="
SIGNED_RES=$(curl -sS -X POST \
  -H "apikey: $TARGET_SUPABASE_SERVICE_KEY" \
  -H "Authorization: Bearer $TARGET_SUPABASE_SERVICE_KEY" \
  -H "Content-Type: application/json" \
  -d '{"expiresIn": 60}' \
  "$TARGET_SUPABASE_URL/storage/v1/object/sign/doctor-kyc-documents/d878fcea-84d9-46db-a828-2347328e9c48/crm_front.jpg")

echo "Signed URL response: $SIGNED_RES"
SIGN_PATH=$(echo "$SIGNED_RES" | jq -r '.signedURL // empty')
if [ -n "$SIGN_PATH" ]; then
  FULL_URL="$TARGET_SUPABASE_URL/storage/v1$SIGN_PATH"
  echo "Downloading via signedURL: $FULL_URL"
  curl -sS "$FULL_URL"
  echo ""
fi
