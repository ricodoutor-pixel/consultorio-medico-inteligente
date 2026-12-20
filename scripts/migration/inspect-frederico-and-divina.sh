#!/usr/bin/env bash
set -uo pipefail
source /root/pyr-migration-export/.target.env

echo "=== 1. DADOS COMPLETOS DE DR. FREDERICO MENEZES ==="
psql "$TARGET_DB_URL" -c "
SELECT d.id, d.user_id, p.full_name, d.crm, d.crm_state, d.specialty, d.city, p.phone, u.email, d.bio, d.created_at
FROM public.doctors d
LEFT JOIN public.profiles p ON p.id = d.user_id
LEFT JOIN auth.users u ON u.id = d.user_id
WHERE p.full_name ILIKE '%Frederico%' OR d.crm = '54892';"

echo "=== 2. BAIXANDO crm_front.jpg DE DIVINA ETERNA DAMACENA ==="
SIGN=$(curl -sS -X POST \
  -H "apikey: $TARGET_SUPABASE_SERVICE_KEY" \
  -H "Authorization: Bearer $TARGET_SUPABASE_SERVICE_KEY" \
  -H "Content-Type: application/json" \
  -d '{"expiresIn": 120}' \
  "$TARGET_SUPABASE_URL/storage/v1/object/sign/doctor-kyc-documents/086c5f41-eb2f-46c4-b98e-b67ae9157e0b/crm_front.jpg" | jq -r '.signedURL')
curl -sS -o /tmp/divina_crbm_front.jpg "$TARGET_SUPABASE_URL/storage/v1$SIGN"
file /tmp/divina_crbm_front.jpg
ls -lh /tmp/divina_crbm_front.jpg
