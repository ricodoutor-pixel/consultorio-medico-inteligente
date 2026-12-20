#!/usr/bin/env bash
set -uo pipefail
source /root/pyr-migration-export/.target.env
psql "$TARGET_DB_URL" -c "SELECT event_name, page, created_at FROM public.funnel_events WHERE event_name ILIKE '%farmac%' OR metadata::text ILIKE '%farmac%' OR page ILIKE '%farmac%' ORDER BY created_at DESC LIMIT 10;" 2>&1 || \
psql "$TARGET_DB_URL" -c "SELECT event_name, created_at, left(metadata::text, 120) AS meta FROM public.funnel_events WHERE event_name ILIKE '%farmac%' OR metadata::text ILIKE '%farmac%' ORDER BY created_at DESC LIMIT 10;"
