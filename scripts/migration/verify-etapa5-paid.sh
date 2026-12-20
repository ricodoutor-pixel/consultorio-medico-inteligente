#!/usr/bin/env bash
set -uo pipefail

set -a
source /root/pyr-migration-export/.target.env
set +a

echo "=== 1. webhook_events ==="
psql "$TARGET_DB_URL" -c "SELECT gateway, event_id, event_type, external_reference FROM public.webhook_events WHERE external_reference IN ('194389714120','194388449600','193261215479') LIMIT 10;"
psql "$TARGET_DB_URL" -c "SELECT count(*) AS total_webhook_events FROM public.webhook_events;"

echo "=== 2. payment_webhooks ==="
psql "$TARGET_DB_URL" -c "SELECT payment_id, status, amount, action, created_at FROM public.payment_webhooks WHERE payment_id IN ('194389714120','194388449600','193261215479') ORDER BY created_at DESC LIMIT 10;"

echo "=== 3. payments ==="
psql "$TARGET_DB_URL" -c "SELECT mp_payment_id, status, gross_amount, paid_at, created_at FROM public.payments WHERE mp_payment_id IN ('194389714120','194388449600','193261215479') ORDER BY created_at DESC LIMIT 10;"

echo "=== 4. audit_log ==="
psql "$TARGET_DB_URL" -c "SELECT action, table_name, record_id, created_at FROM public.audit_log WHERE record_id IN ('194389714120','194388449600','193261215479') ORDER BY created_at DESC LIMIT 10;"

echo "=== 5. orientacao_tecnica_orders for 194388449600 ==="
psql "$TARGET_DB_URL" -c "SELECT id, external_reference, status, mp_payment_id, amount, updated_at FROM public.orientacao_tecnica_orders WHERE mp_payment_id = '194388449600';"

echo "=== 6. Check notifications / WhatsApp attempts for user afccaef3-14ad-44e7-a36b-3d89a950dadb today ==="
psql "$TARGET_DB_URL" -c "SELECT title, type, created_at FROM public.notifications WHERE user_id = 'afccaef3-14ad-44e7-a36b-3d89a950dadb' AND created_at > now() - interval '6 hours';"
psql "$TARGET_DB_URL" -c "SELECT count(*) AS notify_attempts FROM public.payment_notify_attempts WHERE created_at > now() - interval '6 hours';"

echo "=== 7. Check all audit_log mp_pix_created / mp_checkout_created in last 24h ==="
psql "$TARGET_DB_URL" -c "SELECT user_id, action, record_id, new_data->>'external_reference' AS ref, created_at FROM public.audit_log WHERE action IN ('mp_pix_created','mp_checkout_created') AND created_at > now() - interval '24 hours' ORDER BY created_at DESC LIMIT 15;"

echo "=== 8. Who is afccaef3-14ad-44e7-a36b-3d89a950dadb? ==="
psql "$TARGET_DB_URL" -c "SELECT id, full_name, role FROM public.profiles WHERE id = 'afccaef3-14ad-44e7-a36b-3d89a950dadb';"
