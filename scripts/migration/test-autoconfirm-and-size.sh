#!/usr/bin/env bash
set -uo pipefail
source /root/pyr-migration-export/.target.env

echo "=== 1. TAMANHO TOTAL DOS ARQUIVOS PRIVADOS (MB) ==="
psql "$TARGET_DB_URL" -c "
SELECT bucket_id, count(*) AS files, round(sum((metadata->>'size')::bigint)/1024.0/1024.0, 2) AS total_mb
FROM storage.objects
WHERE bucket_id IN ('doctor-kyc-documents','legal-documents','prescriptions','orientacao-tecnica')
GROUP BY 1 ORDER BY 1;"

echo "=== 2. TESTE REAL DE CADASTRO NOVO + LOGIN IMEDIATO (SEM CONFIRMAR EMAIL) ==="
EMAIL="teste.cadastro.$(date +%s)@plantayraiz.com.br"
PASS="Teste!$(date +%s%N | head -c 8)"
SU=$(curl -sS -X POST "$TARGET_SUPABASE_URL/auth/v1/signup" \
  -H "apikey: $TARGET_SUPABASE_ANON_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS\",\"data\":{\"full_name\":\"Teste Cadastro Independente\"}}")
UID_NEW=$(echo "$SU" | jq -r '.user.id // .id // empty')
TOK_SU=$(echo "$SU" | jq -r '.access_token // empty')
echo "signup user_id=${UID_NEW:-FALHOU} | token_imediato=$([ -n "$TOK_SU" ] && echo SIM || echo NAO)"

sleep 1
psql "$TARGET_DB_URL" -At -c "select 'profile_criado=' || count(*) from public.profiles where id='$UID_NEW';"

LG=$(curl -sS -X POST "$TARGET_SUPABASE_URL/auth/v1/token?grant_type=password" \
  -H "apikey: $TARGET_SUPABASE_ANON_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS\"}")
echo "login_imediato=$(echo "$LG" | jq -r 'if .access_token then "OK" else (.error_description // .msg // "FALHOU") end')"

# Cleanup
curl -sS -X DELETE "$TARGET_SUPABASE_URL/auth/v1/admin/users/$UID_NEW" \
  -H "apikey: $TARGET_SUPABASE_SERVICE_KEY" \
  -H "Authorization: Bearer $TARGET_SUPABASE_SERVICE_KEY" > /dev/null
psql "$TARGET_DB_URL" -At -c "select 'limpeza_profiles=' || count(*) from public.profiles where id='$UID_NEW';"
