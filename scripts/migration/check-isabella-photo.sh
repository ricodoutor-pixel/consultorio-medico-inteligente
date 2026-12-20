#!/usr/bin/env bash
set -uo pipefail
source /root/pyr-migration-export/.target.env
echo "=== DOCS DE DRA. ISABELLA ARAUJO ==="
psql "$TARGET_DB_URL" -At -F'|' -c "
SELECT k.document_kind, k.storage_path, k.mime_type
FROM public.doctor_kyc_documents k
JOIN public.doctors d ON d.user_id = k.doctor_user_id
LEFT JOIN public.profiles p ON p.id = d.user_id
WHERE p.full_name ILIKE '%Isabella%' OR d.crm ILIKE '%11370%'
ORDER BY k.document_kind;"
echo "=== PROFILE AVATAR ==="
psql "$TARGET_DB_URL" -At -F'|' -c "
SELECT p.full_name, p.avatar_url, d.crm
FROM public.doctors d
LEFT JOIN public.profiles p ON p.id = d.user_id
WHERE p.full_name ILIKE '%Isabella%' OR d.crm ILIKE '%11370%';"
