#!/usr/bin/env bash
set -uo pipefail
source /root/pyr-migration-export/.target.env
set -a
source /opt/plantayraiz/.env
[ -f /opt/jitsi/.env ] && source /opt/jitsi/.env
set +a

echo "=== 1. VERIFICANDO CHAVES NO BANCO / TABELAS DE CONFIG (SO NOMES) ==="
psql "$TARGET_DB_URL" -At -c "
SELECT table_name FROM information_schema.tables
WHERE table_schema='public' AND (table_name ILIKE '%setting%' OR table_name ILIKE '%config%' OR table_name ILIKE '%secret%' OR table_name ILIKE '%key%')
ORDER BY 1;"

echo "=== 2. SINCRONIZANDO SEGREDOS DISPONIVEIS NA VPS PARA wodtrijccrliolbsvtyk ==="
PAYLOAD="[]"
add_secret() {
  local k="$1"
  local v="${2:-}"
  if [ -n "$v" ]; then
    PAYLOAD=$(echo "$PAYLOAD" | jq --arg n "$k" --arg val "$v" '. + [{"name": $n, "value": $val}]')
    echo " + $k"
  fi
}

# Admin phone BR (same as ADMIN_WHATSAPP if set, fallback 5511987131241)
add_secret "ADMIN_PHONE_BR" "5511987131241"
add_secret "META_ACCESS_TOKEN" "${META_ACCESS_TOKEN:-}"
add_secret "META_APP_SECRET" "${META_APP_SECRET:-}"
add_secret "WAHA_API_KEY" "${WAHA_API_KEY:-}"
add_secret "WAHA_API_URL" "${WAHA_URL:-}"

# Jitsi vars if present in /opt/jitsi/.env
grep -oE '^[A-Z0-9_]*JITSI[A-Z0-9_]*=' /opt/jitsi/.env 2>/dev/null || true
grep -oE '^(PUBLIC_URL|JWT_APP_ID|JWT_APP_SECRET)=' /opt/jitsi/.env 2>/dev/null || true
if [ -n "${JWT_APP_ID:-}" ] && [ -n "${JWT_APP_SECRET:-}" ]; then
  add_secret "JITSI_APP_ID" "$JWT_APP_ID"
  add_secret "JITSI_APP_SECRET" "$JWT_APP_SECRET"
  add_secret "JITSI_DOMAIN" "${PUBLIC_URL:-https://video.plantayraiz.com.br}"
fi

COUNT=$(echo "$PAYLOAD" | jq 'length')
echo "Enviando $COUNT segredos para wodtrijccrliolbsvtyk..."
if [ "$COUNT" -gt 0 ]; then
  HTTP=$(curl -sS -o /tmp/secrets_res.txt -w "%{http_code}" -X POST \
    -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" \
    -H "Content-Type: application/json" \
    -d "$PAYLOAD" \
    "https://api.supabase.com/v1/projects/wodtrijccrliolbsvtyk/secrets")
  echo "HTTP $HTTP"
fi

echo "=== 3. LISTA ATUAL DE SEGREDOS EM wodtrijccrliolbsvtyk (APENAS NOMES) ==="
curl -sS -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" \
  "https://api.supabase.com/v1/projects/wodtrijccrliolbsvtyk/secrets" | jq -r '.[].name' | sort
