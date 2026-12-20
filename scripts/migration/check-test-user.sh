#!/usr/bin/env bash
set -euo pipefail
source /root/pyr-migration-export/.target.env
psql "$TARGET_DB_URL" -c "SELECT id, full_name FROM public.profiles WHERE id = 'afccaef3-14ad-44e7-a36b-3d89a950dadb';"
psql "$TARGET_DB_URL" -c "SELECT id, full_name, crm FROM public.doctors WHERE user_id = 'afccaef3-14ad-44e7-a36b-3d89a950dadb';"
psql "$TARGET_DB_URL" -c "SELECT payment_id, status, amount, action, created_at FROM public.payment_webhooks ORDER BY created_at DESC LIMIT 10;"
