#!/usr/bin/env bash
set -uo pipefail
source /root/pyr-migration-export/.target.env

echo "=== 1. Existing vendor row(s) ==="
psql "$TARGET_DB_URL" -c "SELECT id, store_name, vendor_category, kyc_status, is_kyc_approved, is_active, created_at FROM public.vendors;"

echo "=== 2. vendor_terms_consents ==="
psql "$TARGET_DB_URL" -c "SELECT count(*) AS total_consents FROM public.vendor_terms_consents;"
psql "$TARGET_DB_URL" -c "SELECT column_name, data_type FROM information_schema.columns WHERE table_schema='public' AND table_name='vendor_terms_consents' ORDER BY ordinal_position;"

echo "=== 3. profiles user_type counts ==="
psql "$TARGET_DB_URL" -c "SELECT user_type, count(*) FROM public.profiles GROUP BY 1 ORDER BY 2 DESC;" 2>&1 || true

echo "=== 4. vendors RLS policies ==="
psql "$TARGET_DB_URL" -c "SELECT policyname, cmd, roles FROM pg_policies WHERE schemaname='public' AND tablename='vendors';"

echo "=== 5. Check page_views / analytics / leads for cadastro-farmacia ==="
psql "$TARGET_DB_URL" -c "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND (table_name ILIKE '%view%' OR table_name ILIKE '%event%' OR table_name ILIKE '%funnel%' OR table_name ILIKE '%lead%') ORDER BY 1;"
