#!/usr/bin/env bash
set -uo pipefail
source /root/pyr-migration-export/.target.env

echo "=== CHECKING FIRST 5 KYC FILES IN TARGET STORAGE ==="
psql "$TARGET_DB_URL" -At -c "SELECT name FROM storage.objects WHERE bucket_id='doctor-kyc-documents' LIMIT 5;" | while read -r name; do
  SIGNED_RES=$(curl -sS -X POST \
    -H "apikey: $TARGET_SUPABASE_SERVICE_KEY" \
    -H "Authorization: Bearer $TARGET_SUPABASE_SERVICE_KEY" \
    -H "Content-Type: application/json" \
    -d '{"expiresIn": 60}' \
    "$TARGET_SUPABASE_URL/storage/v1/object/sign/doctor-kyc-documents/$name")
  SIGN_PATH=$(echo "$SIGNED_RES" | jq -r '.signedURL // empty')
  if [ -n "$SIGN_PATH" ]; then
    CODE=$(curl -sS -o /dev/null -w "%{http_code}" "$TARGET_SUPABASE_URL/storage/v1$SIGN_PATH")
    echo "$name -> HTTP $CODE"
  else
    echo "$name -> Sign failed: $SIGNED_RES"
  fi
done
