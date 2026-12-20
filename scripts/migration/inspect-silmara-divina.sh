#!/usr/bin/env bash
set -uo pipefail
source /root/pyr-migration-export/.target.env

echo "=== 1. DADOS DE SILMARA E DIVINA ==="
psql "$TARGET_DB_URL" -c "
SELECT p.full_name, d.crm, d.crm_state, d.specialty, d.city, p.phone, u.email, d.bio, to_char(d.created_at,'DD/MM/YYYY HH24:MI') AS cadastro
FROM public.doctors d
LEFT JOIN public.profiles p ON p.id = d.user_id
LEFT JOIN auth.users u ON u.id = d.user_id
WHERE p.full_name ILIKE '%Silmara%' OR p.full_name ILIKE '%Divina%';"

echo "=== 2. DOCUMENTOS ANEXADOS DE SILMARA ==="
psql "$TARGET_DB_URL" -At -F'|' -c "
SELECT k.document_kind, k.mime_type, k.size_bytes, k.verification_status, k.storage_path, COALESCE(k.verification_notes,''), to_char(k.created_at,'DD/MM/YYYY')
FROM public.doctor_kyc_documents k
JOIN public.doctors d ON d.user_id = k.doctor_user_id
LEFT JOIN public.profiles p ON p.id = d.user_id
WHERE p.full_name ILIKE '%Silmara%'
ORDER BY k.document_kind;"

echo "=== 3. DOCUMENTOS ANEXADOS DE DIVINA ==="
psql "$TARGET_DB_URL" -At -F'|' -c "
SELECT k.document_kind, k.mime_type, k.size_bytes, k.verification_status, k.storage_path, COALESCE(k.verification_notes,''), to_char(k.created_at,'DD/MM/YYYY')
FROM public.doctor_kyc_documents k
JOIN public.doctors d ON d.user_id = k.doctor_user_id
LEFT JOIN public.profiles p ON p.id = d.user_id
WHERE p.full_name ILIKE '%Divina%'
ORDER BY k.document_kind;"
