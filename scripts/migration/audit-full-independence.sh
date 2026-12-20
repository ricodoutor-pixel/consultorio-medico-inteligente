#!/usr/bin/env bash
set -uo pipefail
source /root/pyr-migration-export/.target.env

echo "=== 1. PROJETOS NA CONTA SUPABASE (via Management API) ==="
if [ -n "${SUPABASE_ACCESS_TOKEN:-}" ]; then
  curl -sS -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" "https://api.supabase.com/v1/projects" | jq -c '.[] | {id, name, region, status}' 2>&1 || echo "ERRO API projects"
else
  echo "SUPABASE_ACCESS_TOKEN vazio"
fi

echo "=== 2. SEGREDOS ATUAIS EM wodtrijccrliolbsvtyk (APENAS NOMES) ==="
if [ -n "${SUPABASE_ACCESS_TOKEN:-}" ]; then
  curl -sS -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" "https://api.supabase.com/v1/projects/wodtrijccrliolbsvtyk/secrets" | jq -r '.[].name' 2>&1 | sort
fi

echo "=== 3. FUNCOES DEPLOYADAS EM wodtrijccrliolbsvtyk (TOTAL) ==="
if [ -n "${SUPABASE_ACCESS_TOKEN:-}" ]; then
  curl -sS -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" "https://api.supabase.com/v1/projects/wodtrijccrliolbsvtyk/functions" | jq -r 'length' 2>&1
fi

echo "=== 4. SITE AO VIVO plantayraiz.com.br (qual banco usa?) ==="
HTML=$(curl -sSL -m 20 "https://plantayraiz.com.br")
JS_PATH=$(echo "$HTML" | grep -oE '/assets/index-[^"]+\.js' | head -n 1)
echo "Main JS: $JS_PATH"
if [ -n "$JS_PATH" ]; then
  JS_BODY=$(curl -sSL -m 20 "https://plantayraiz.com.br$JS_PATH")
  echo "Refs encontradas no bundle ao vivo:"
  echo "$JS_BODY" | grep -oE '[a-z]{20}\.supabase\.co' | sort -u
fi

echo "=== 5. CHAVES DISPONIVEIS EM /opt/plantayraiz/.env (APENAS NOMES) ==="
grep -oE '^[A-Z0-9_]+=' /opt/plantayraiz/.env | sort -u
