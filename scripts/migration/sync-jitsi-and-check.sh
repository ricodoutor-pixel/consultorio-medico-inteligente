#!/usr/bin/env bash
set -uo pipefail
source /root/pyr-migration-export/.target.env
set -a
[ -f /opt/jitsi/.env ] && source /opt/jitsi/.env
set +a

echo "=== 1. SINCRONIZANDO JITSI SECRETS ==="
PAYLOAD="[]"
for k in JITSI_DOMAIN JITSI_APP_ID JITSI_APP_SECRET; do
  v="${!k:-}"
  if [ -n "$v" ]; then
    PAYLOAD=$(echo "$PAYLOAD" | jq --arg n "$k" --arg val "$v" '. + [{"name": $n, "value": $val}]')
    echo " + $k"
  fi
done
COUNT=$(echo "$PAYLOAD" | jq 'length')
if [ "$COUNT" -gt 0 ]; then
  curl -sS -o /dev/null -w "Jitsi sync HTTP %{http_code}\n" -X POST \
    -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" \
    -H "Content-Type: application/json" \
    -d "$PAYLOAD" \
    "https://api.supabase.com/v1/projects/wodtrijccrliolbsvtyk/secrets"
fi

echo "=== 2. KEYS EM public.system_settings (SO NOMES) ==="
psql "$TARGET_DB_URL" -At -c "SELECT key FROM public.system_settings ORDER BY 1 LIMIT 50;" 2>&1 || true

echo "=== 3. CHECANDO brisa-health-check AGORA ==="
curl -sS -m 30 -X POST "$TARGET_SUPABASE_URL/functions/v1/brisa-health-check" \
  -H "apikey: $TARGET_SUPABASE_ANON_KEY" \
  -H "Authorization: Bearer $TARGET_SUPABASE_ANON_KEY" \
  -H "Content-Type: application/json" -d '{}' | jq -c '{health, score, secrets, database, evolution}'
