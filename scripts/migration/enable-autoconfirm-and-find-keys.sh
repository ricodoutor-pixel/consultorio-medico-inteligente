#!/usr/bin/env bash
set -uo pipefail
source /root/pyr-migration-export/.target.env

echo "=== 1. ATIVANDO mailer_autoconfirm=true EM wodtrijccrliolbsvtyk ==="
PATCH_RES=$(curl -sS -X PATCH \
  -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"mailer_autoconfirm":true}' \
  "https://api.supabase.com/v1/projects/wodtrijccrliolbsvtyk/config/auth")
echo "Auth config updated: mailer_autoconfirm=$(echo "$PATCH_RES" | jq -r '.mailer_autoconfirm')"

echo "=== 2. CONFERINDO /auth/v1/settings ==="
curl -sS "$TARGET_SUPABASE_URL/auth/v1/settings" \
  -H "apikey: $TARGET_SUPABASE_ANON_KEY" | jq -c '{mailer_autoconfirm, disable_signup, external_email: .external.email}'

echo "=== 3. PROCURANDO CHAVES GEMINI / MERCADO PAGO NA VPS (SO NOMES E ARQUIVOS, ZERO VALORES) ==="
grep -rn -l -E '(GEMINI_API_KEY|GOOGLE_GENERATIVE_AI_API_KEY|MERCADO_PAGO_ACCESS_TOKEN|MP_ACCESS_TOKEN|MERCADO_PAGO_WEBHOOK_SECRET)' /opt/plantayraiz /root 2>/dev/null | grep -vE 'node_modules|\.git|\.backup|\.sql|dist/|scripts/migration/' | head -n 30 || true

echo "=== 4. VERIFICANDO CONTAINERS DOCKER PARA ENVS (SO NOMES) ==="
docker ps --format '{{.Names}}' 2>/dev/null | while read -r cname; do
  MATCHES=$(docker inspect "$cname" --format '{{range .Config.Env}}{{println .}}{{end}}' 2>/dev/null | grep -oE '^[A-Z0-9_]*(GEMINI|MERCADO|MP_|GOOGLE_AI|ANTHROPIC|OPENAI)[A-Z0-9_]*' || true)
  if [ -n "$MATCHES" ]; then
    echo "Container $cname: $MATCHES"
  fi
done
