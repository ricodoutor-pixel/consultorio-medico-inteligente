#!/usr/bin/env bash
set -uo pipefail
source /root/pyr-migration-export/.target.env

echo "=== 1. ARQUIVOS PRIVADOS NO STORAGE DE wodtrijccrliolbsvtyk (DOWNLOAD REAL) ==="
psql "$TARGET_DB_URL" -At -c "SELECT bucket_id, count(*) FROM storage.objects GROUP BY 1 ORDER BY 1;"

test_private() {
  local bucket="$1"
  local path
  path=$(psql "$TARGET_DB_URL" -At -c "SELECT name FROM storage.objects WHERE bucket_id='$bucket' AND name NOT LIKE 'test-%' LIMIT 1;")
  if [ -z "$path" ]; then
    echo "  [$bucket] sem registros"
    return
  fi
  local sign_res sign_path code size
  sign_res=$(curl -sS -X POST \
    -H "apikey: $TARGET_SUPABASE_SERVICE_KEY" \
    -H "Authorization: Bearer $TARGET_SUPABASE_SERVICE_KEY" \
    -H "Content-Type: application/json" \
    -d '{"expiresIn": 60}' \
    "$TARGET_SUPABASE_URL/storage/v1/object/sign/$bucket/$path")
  sign_path=$(echo "$sign_res" | jq -r '.signedURL // empty')
  if [ -n "$sign_path" ]; then
    curl -sS -m 30 -o /tmp/test_dl.bin -w "  [$bucket] $path -> HTTP %{http_code}, %{size_download} bytes\n" "$TARGET_SUPABASE_URL/storage/v1$sign_path"
  else
    echo "  [$bucket] $path -> ERRO SIGN: $sign_res"
  fi
}

test_private "doctor-kyc-documents"
test_private "legal-documents"
test_private "prescriptions"
test_private "orientacao-tecnica"

echo "=== 2. SEGREDOS CONFIGURADOS EM wodtrijccrliolbsvtyk (SO NOMES) ==="
curl -sS -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" \
  "https://api.supabase.com/v1/projects/wodtrijccrliolbsvtyk/secrets" | jq -r '.[].name' | sort | tr '\n' ' '; echo ""

echo "=== 3. TESTE BRISA HEALTH & CHAT-BRISA ==="
curl -sS -m 25 -X POST "$TARGET_SUPABASE_URL/functions/v1/brisa-health-check" \
  -H "apikey: $TARGET_SUPABASE_ANON_KEY" \
  -H "Authorization: Bearer $TARGET_SUPABASE_ANON_KEY" \
  -H "Content-Type: application/json" -d '{}' | jq -c '{health, score, secrets, database, evolution}'

echo "=== 4. TESTE VITRINE (doctors_public) ==="
curl -sS -I -H "apikey: $TARGET_SUPABASE_ANON_KEY" -H "Range-Unit: items" -H "Prefer: count=exact" \
  "$TARGET_SUPABASE_URL/rest/v1/doctors_public" | grep -i "content-range"

echo "=== 5. TESTE AUTH (89 USUARIOS + AUTOCONFIRM) ==="
psql "$TARGET_DB_URL" -At -c "SELECT 'users=' || count(*) || ' hashes=' || count(encrypted_password) FILTER (WHERE encrypted_password LIKE '\$2%') || ' confirmados=' || count(email_confirmed_at) FROM auth.users;"
curl -sS "$TARGET_SUPABASE_URL/auth/v1/settings" -H "apikey: $TARGET_SUPABASE_ANON_KEY" | jq -c '{mailer_autoconfirm, disable_signup}'

echo "=== 6. SITE AO VIVO plantayraiz.com.br ==="
HTML=$(curl -sSL -m 20 "https://plantayraiz.com.br")
JS_PATH=$(echo "$HTML" | grep -oE '/assets/index-[^"]+\.js' | head -n 1)
echo "JS: $JS_PATH"
[ -n "$JS_PATH" ] && curl -sSL -m 20 "https://plantayraiz.com.br$JS_PATH" | grep -oE '[a-z]{20}\.supabase\.co' | sort -u

echo "=== 7. PM2 NA VPS (RESUMO) ==="
pm2 jlist | jq -c '.[] | {name, status: .pm2_env.status, restarts: .pm2_env.restart_time}'
