#!/usr/bin/env bash
set -uo pipefail
source /root/pyr-migration-export/.target.env

echo "=== 1. SEGREDOS ATUAIS EM wodtrijccrliolbsvtyk (NOMES) ==="
curl -sS -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" \
  "https://api.supabase.com/v1/projects/wodtrijccrliolbsvtyk/secrets" | jq -r '.[].name' | sort | tr '\n' ' '; echo ""

echo "=== 2. TESTE brisa-health-check ==="
curl -sS -m 30 -X POST "$TARGET_SUPABASE_URL/functions/v1/brisa-health-check" \
  -H "apikey: $TARGET_SUPABASE_ANON_KEY" \
  -H "Authorization: Bearer $TARGET_SUPABASE_ANON_KEY" \
  -H "Content-Type: application/json" -d '{}' | jq -c '{health, score, secrets, database, evolution}'

echo "=== 3. TESTE mp-health-check (Mercado Pago ao vivo) ==="
curl -sS -m 30 -X POST "$TARGET_SUPABASE_URL/functions/v1/mp-health-check" \
  -H "apikey: $TARGET_SUPABASE_SERVICE_KEY" \
  -H "Authorization: Bearer $TARGET_SUPABASE_SERVICE_KEY" \
  -H "Content-Type: application/json" -d '{}' | head -c 500; echo ""

echo "=== 4. TESTE AO VIVO DE IA (brisa-web-chat com Gemini direto) ==="
curl -sS -m 30 -X POST "$TARGET_SUPABASE_URL/functions/v1/brisa-web-chat" \
  -H "apikey: $TARGET_SUPABASE_ANON_KEY" \
  -H "Authorization: Bearer $TARGET_SUPABASE_ANON_KEY" \
  -H "Content-Type: application/json" \
  -d '{"message":"Ola, como funciona a orientacao tecnica?"}' | head -c 500; echo ""
