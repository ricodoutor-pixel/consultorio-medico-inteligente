#!/usr/bin/env bash
set -uo pipefail
source /root/pyr-migration-export/.target.env

SIGN=$(curl -sS -X POST \
  -H "apikey: $TARGET_SUPABASE_SERVICE_KEY" \
  -H "Authorization: Bearer $TARGET_SUPABASE_SERVICE_KEY" \
  -H "Content-Type: application/json" \
  -d '{"expiresIn": 120}' \
  "$TARGET_SUPABASE_URL/storage/v1/object/sign/doctor-kyc-documents/fc4d2ffc-6ce2-454c-92e8-d2ddb5869c9b/crm_front.pdf" | jq -r '.signedURL')

curl -sS -o /tmp/isabella_crm.pdf "$TARGET_SUPABASE_URL/storage/v1$SIGN"
file /tmp/isabella_crm.pdf
ls -lh /tmp/isabella_crm.pdf
which pdftoppm pdfimages gs python3 2>/dev/null || true
