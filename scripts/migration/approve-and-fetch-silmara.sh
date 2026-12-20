#!/usr/bin/env bash
set -uo pipefail
source /root/pyr-migration-export/.target.env

echo "=== BAIXANDO SELFIE DE SILMARA ==="
SIGN=$(curl -sS -X POST \
  -H "apikey: $TARGET_SUPABASE_SERVICE_KEY" \
  -H "Authorization: Bearer $TARGET_SUPABASE_SERVICE_KEY" \
  -H "Content-Type: application/json" \
  -d '{"expiresIn": 120}' \
  "$TARGET_SUPABASE_URL/storage/v1/object/sign/doctor-kyc-documents/2692cf15-a6ab-455d-8a43-1d09310fc03a/selfie.png" | jq -r '.signedURL')

curl -sS -o /tmp/psic-silmara-kamla.png "$TARGET_SUPABASE_URL/storage/v1$SIGN"
file /tmp/psic-silmara-kamla.png
ls -lh /tmp/psic-silmara-kamla.png

echo "=== APROVANDO SILMARA NO BANCO (is_verified = true) ==="
psql "$TARGET_DB_URL" -c "
UPDATE public.doctors
SET is_verified = true, updated_at = now()
WHERE user_id = '2692cf15-a6ab-455d-8a43-1d09310fc03a'
RETURNING id, crm, crm_state, is_verified;"

psql "$TARGET_DB_URL" -c "
UPDATE public.doctor_kyc_documents
SET verification_status = 'approved', verification_notes = 'CFP 06/219220 ATIVO conferido em 06/12/2026', updated_at = now()
WHERE doctor_user_id = '2692cf15-a6ab-455d-8a43-1d09310fc03a';"
