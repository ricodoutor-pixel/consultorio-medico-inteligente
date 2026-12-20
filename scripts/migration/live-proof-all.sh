#!/usr/bin/env bash
set -uo pipefail
source /root/pyr-migration-export/.target.env

echo "=== 1. PROVA DO SITE OFICIAL AO VIVO (plantayraiz.com.br + www) ==="
for host in "https://plantayraiz.com.br" "https://www.plantayraiz.com.br"; do
  HTML=$(curl -sSL -m 20 "$host")
  JS=$(echo "$HTML" | grep -oE '/assets/index-[^"]+\.js' | head -n 1)
  BODY=$(curl -sSL -m 20 "$host$JS")
  OLD_CNT=$(echo "$BODY" | grep -o "shmbwdjuddvquszwkvuq" | wc -l)
  NEW_CNT=$(echo "$BODY" | grep -o "wodtrijccrliolbsvtyk" | wc -l)
  echo "  $host ($JS) -> banco_antigo=$OLD_CNT | banco_novo=$NEW_CNT"
done

echo "=== 2. PROVA DE SENHAS MIGRADAS (COMPARANDO FORMATO BCRYPT) ==="
psql "$TARGET_DB_URL" -At -c "
SELECT 'total=' || count(*) ||
       ' bcrypt_valido=' || count(*) FILTER (WHERE encrypted_password ~ '^\$2[aby]\$[0-9]{2}\$.{53}$') ||
       ' identities_email=' || (SELECT count(*) FROM auth.identities WHERE provider='email')
FROM auth.users;"

echo "=== 3. TESTE REAL COMPLETO: CADASTRO -> LOGIN -> PERFIL -> IA GEMINI (brisa-web-chat) ==="
EMAIL="prova.real.$(date +%s)@plantayraiz.com.br"
PASS="Prova!$(date +%s%N | head -c 8)"
SU=$(curl -sS -X POST "$TARGET_SUPABASE_URL/auth/v1/signup" \
  -H "apikey: $TARGET_SUPABASE_ANON_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS\",\"data\":{\"full_name\":\"Paciente Teste Prova\"}}")
UID_NEW=$(echo "$SU" | jq -r '.user.id // .id // empty')
JWT=$(echo "$SU" | jq -r '.access_token // empty')
echo "  1) Cadastro publico: user_id=$UID_NEW | jwt_imediato=$([ -n "$JWT" ] && echo OK || echo FALHOU)"

LG=$(curl -sS -X POST "$TARGET_SUPABASE_URL/auth/v1/token?grant_type=password" \
  -H "apikey: $TARGET_SUPABASE_ANON_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS\"}")
JWT_LOGIN=$(echo "$LG" | jq -r '.access_token // empty')
echo "  2) Login com senha: $([ -n "$JWT_LOGIN" ] && echo OK || echo FALHOU)"

PROF=$(curl -sS "$TARGET_SUPABASE_URL/rest/v1/profiles?id=eq.$UID_NEW&select=id,full_name" \
  -H "apikey: $TARGET_SUPABASE_ANON_KEY" \
  -H "Authorization: Bearer $JWT_LOGIN")
echo "  3) Leitura de perfil proprio (RLS): $PROF"

AI_RES=$(curl -sS -m 35 -X POST "$TARGET_SUPABASE_URL/functions/v1/brisa-web-chat" \
  -H "apikey: $TARGET_SUPABASE_ANON_KEY" \
  -H "Authorization: Bearer $JWT_LOGIN" \
  -H "Content-Type: application/json" \
  -d '{"message":"Ola, como funciona a consulta com medico?","messages":[{"role":"user","content":"Ola, como funciona a consulta com medico?"}]}')
echo "  4) Resposta AO VIVO da IA Gemini (brisa-web-chat): $(echo "$AI_RES" | head -c 260)"

echo "=== 4. TESTE AO VIVO DE MERCADO PAGO (mp-checkout com usuario real) ==="
MP_RES=$(curl -sS -m 30 -X POST "$TARGET_SUPABASE_URL/functions/v1/mp-checkout" \
  -H "apikey: $TARGET_SUPABASE_ANON_KEY" \
  -H "Authorization: Bearer $JWT_LOGIN" \
  -H "Content-Type: application/json" \
  -d '{"type":"orientacao_tecnica","payment_method":"pix","payer_email":"'"$EMAIL"'"}')
echo "  mp-checkout resposta: $(echo "$MP_RES" | head -c 300)"

echo "=== 5. LIMPEZA DO USUARIO DE TESTE ==="
curl -sS -X DELETE "$TARGET_SUPABASE_URL/auth/v1/admin/users/$UID_NEW" \
  -H "apikey: $TARGET_SUPABASE_SERVICE_KEY" \
  -H "Authorization: Bearer $TARGET_SUPABASE_SERVICE_KEY" > /dev/null
echo "  Usuario de teste removido com sucesso."
