#!/usr/bin/env bash
set -uo pipefail
source /root/pyr-migration-export/.target.env

echo "=== DADOS EM doctors + profiles ==="
psql "$TARGET_DB_URL" -c "
SELECT d.id, d.user_id, p.full_name, d.crm, d.crm_state, d.specialty, d.city, p.phone, u.email, d.created_at
FROM public.doctors d
LEFT JOIN public.profiles p ON p.id = d.user_id
LEFT JOIN auth.users u ON u.id = d.user_id
WHERE p.full_name ILIKE '%Gustavo Pereira%' OR d.crm = '61420';"

echo "=== DOCUMENTOS KYC ANEXADOS ==="
psql "$TARGET_DB_URL" -At -F'|' -c "
SELECT k.document_kind, k.storage_path, k.mime_type, k.verification_status, COALESCE(k.verification_notes,'')
FROM public.doctor_kyc_documents k
JOIN public.doctors d ON d.user_id = k.doctor_user_id
LEFT JOIN public.profiles p ON p.id = d.user_id
WHERE p.full_name ILIKE '%Gustavo Pereira%' OR d.crm = '61420'
ORDER BY k.document_kind;"
