#!/usr/bin/env bash
set -uo pipefail
source /root/pyr-migration-export/.target.env

echo "=== 1. vendors table ==="
psql "$TARGET_DB_URL" -c "SELECT count(*) AS total_vendors FROM public.vendors;"
psql "$TARGET_DB_URL" -c "SELECT status, vendor_category, count(*) FROM public.vendors GROUP BY 1, 2;"

echo "=== 2. user_roles with vendor/pharmacy/lojista ==="
psql "$TARGET_DB_URL" -c "SELECT role, count(*) FROM public.user_roles GROUP BY 1 ORDER BY 2 DESC;"

echo "=== 3. auth.users raw_user_meta_data mentioning farmacia/lojista/vendor ==="
psql "$TARGET_DB_URL" -c "SELECT count(*) AS auth_pharmacy_users FROM auth.users WHERE raw_user_meta_data::text ILIKE '%farmac%' OR raw_user_meta_data::text ILIKE '%lojist%' OR raw_user_meta_data::text ILIKE '%vendor%';"

echo "=== 4. pharmacy-kyc storage objects ==="
psql "$TARGET_DB_URL" -c "SELECT bucket_id, count(*) FROM storage.objects WHERE bucket_id ILIKE '%farmac%' OR bucket_id ILIKE '%vendor%' OR bucket_id ILIKE '%pharmac%' GROUP BY 1;"

echo "=== 5. vendor_applications / pharmacy tables if any ==="
psql "$TARGET_DB_URL" -c "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND (table_name ILIKE '%farmac%' OR table_name ILIKE '%pharmac%' OR table_name ILIKE '%vendor%' OR table_name ILIKE '%lojist%') ORDER BY 1;"

echo "=== 6. leads / funnel / audit_log for cadastro-farmacia ==="
psql "$TARGET_DB_URL" -c "SELECT count(*) AS audit_farmacia FROM public.audit_log WHERE action ILIKE '%farmac%' OR action ILIKE '%vendor%' OR table_name = 'vendors';"
psql "$TARGET_DB_URL" -c "SELECT count(*) AS leads_farmacia FROM public.leads WHERE source ILIKE '%farmac%' OR notes ILIKE '%farmac%';" 2>/dev/null || true

echo "=== 7. vendors columns ==="
psql "$TARGET_DB_URL" -c "SELECT column_name, data_type, is_nullable FROM information_schema.columns WHERE table_schema='public' AND table_name='vendors' ORDER BY ordinal_position;"
