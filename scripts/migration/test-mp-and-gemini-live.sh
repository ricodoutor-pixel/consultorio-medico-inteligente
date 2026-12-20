#!/usr/bin/env bash
set -uo pipefail
source /root/pyr-migration-export/.target.env

echo "=== 1. MP HEALTH CHECK (MERCADO PAGO AO VIVO) ==="
curl -sS -m 25 -X POST "$TARGET_SUPABASE_URL/functions/v1/mp-health-check" \
  -H "x-cron-secret: $CRON_SECRET" \
  -H "Content-Type: application/json" -d '{}' | head -c 400; echo ""

echo "=== 2. CHAT-BRISA (GOOGLE GEMINI DIRETO AO VIVO) ==="
curl -sS -m 30 -X POST "$TARGET_SUPABASE_URL/functions/v1/chat-brisa" \
  -H "Authorization: Bearer $TARGET_SUPABASE_SERVICE_KEY" \
  -H "apikey: $TARGET_SUPABASE_SERVICE_KEY" \
  -H "Content-Type: application/json" \
  -d '{"message":"Ola, quero saber sobre tratamento para insonia com cannabis medicinal.","role":"patient","phone":"5511999990000"}' | head -c 500; echo ""
