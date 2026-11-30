#!/usr/bin/env bash
set -uo pipefail

source /root/pyr-migration-export/.target.env

echo "=== BACKING UP CURRENT /opt/plantayraiz/.env ==="
cp /opt/plantayraiz/.env /opt/plantayraiz/.env.bak.$(date +%Y%m%d_%H%M%S)

echo "=== UPDATING SUPABASE URL & KEYS IN /opt/plantayraiz/.env ==="
sed -i 's|^SUPABASE_URL=.*|SUPABASE_URL="https://wodtrijccrliolbsvtyk.supabase.co"|' /opt/plantayraiz/.env
sed -i 's|^VITE_SUPABASE_URL=.*|VITE_SUPABASE_URL="https://wodtrijccrliolbsvtyk.supabase.co"|' /opt/plantayraiz/.env
sed -i 's|^VITE_SUPABASE_PROJECT_ID=.*|VITE_SUPABASE_PROJECT_ID="wodtrijccrliolbsvtyk"|' /opt/plantayraiz/.env
sed -i 's|^SUPABASE_PROJECT_ID=.*|SUPABASE_PROJECT_ID="wodtrijccrliolbsvtyk"|' /opt/plantayraiz/.env
sed -i "s|^SUPABASE_PUBLISHABLE_KEY=.*|SUPABASE_PUBLISHABLE_KEY=\"$TARGET_SUPABASE_ANON_KEY\"|" /opt/plantayraiz/.env
sed -i "s|^VITE_SUPABASE_PUBLISHABLE_KEY=.*|VITE_SUPABASE_PUBLISHABLE_KEY=\"$TARGET_SUPABASE_ANON_KEY\"|" /opt/plantayraiz/.env
sed -i "s|^SUPABASE_SERVICE_ROLE_KEY=.*|SUPABASE_SERVICE_ROLE_KEY=\"$TARGET_SUPABASE_SERVICE_KEY\"|" /opt/plantayraiz/.env

echo "=== VERIFYING /opt/plantayraiz/.env SUPABASE CONFIG ==="
grep -E "SUPABASE_URL|SUPABASE_PROJECT_ID|VITE_SUPABASE_URL" /opt/plantayraiz/.env

echo "=== RESTARTING PM2 SERVICES ON VPS ==="
pm2 restart all
pm2 save

echo "=== PM2 STATUS ==="
pm2 list
