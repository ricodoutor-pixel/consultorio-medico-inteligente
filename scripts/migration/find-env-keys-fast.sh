#!/usr/bin/env bash
set -uo pipefail
source /root/pyr-migration-export/.target.env

echo "=== 1. AUTH SETTINGS ATUAIS ==="
curl -sS "$TARGET_SUPABASE_URL/auth/v1/settings" \
  -H "apikey: $TARGET_SUPABASE_ANON_KEY" | jq -c '{mailer_autoconfirm, disable_signup, external_email: .external.email}'

echo "=== 2. ARQUIVOS .env NA VPS ==="
find /root /opt -maxdepth 3 -name '*env*' -type f 2>/dev/null | grep -vE 'node_modules|\.git'

echo "=== 3. PROCURANDO GEMINI/MERCADO_PAGO NOS .env ==="
for f in $(find /root /opt -maxdepth 3 -name '*env*' -type f 2>/dev/null | grep -vE 'node_modules|\.git'); do
  HITS=$(grep -oE '^[A-Z0-9_]*(GEMINI|MERCADO|MP_|GOOGLE_AI|GOOGLE_GEN|OPENAI)[A-Z0-9_]*=' "$f" 2>/dev/null || true)
  if [ -n "$HITS" ]; then
    echo "$f -> $HITS"
  fi
done

echo "=== 4. CONTAINERS DOCKER ==="
docker ps --format '{{.Names}}' 2>/dev/null
