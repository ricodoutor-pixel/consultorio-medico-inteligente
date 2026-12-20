#!/usr/bin/env bash
set -uo pipefail
set -a
source /root/pyr-migration-export/.target.env
set +a

echo "=== 1. ATUALIZANDO REPO NA VPS E REDEPLOY DE brisa-web-chat / brisa-voice-chat ==="
cd /opt/plantayraiz
git fetch -q origin main
git merge --ff-only -q origin/main || true

SUPA_BIN=$(command -v supabase || echo "npx supabase")
$SUPA_BIN functions deploy brisa-web-chat brisa-voice-chat --project-ref wodtrijccrliolbsvtyk --no-verify-jwt --use-api --yes 2>&1 || true

echo "=== 2. TESTE REAL COMPLETO: CADASTRO -> LOGIN -> IA GEMINI -> PIX MERCADO PAGO ==="
EMAIL="prova.final.$(date +%s)@plantayraiz.com.br"
PASS="Prova!$(date +%s%N | head -c 8)"
SU=$(curl -sS -X POST "$TARGET_SUPABASE_URL/auth/v1/signup" \
  -H "apikey: $TARGET_SUPABASE_ANON_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS\",\"data\":{\"full_name\":\"Paciente Prova Final\"}}")
UID_NEW=$(echo "$SU" | jq -r '.user.id // .id // empty')
JWT=$(echo "$SU" | jq -r '.access_token // empty')
echo "  1) Cadastro + JWT imediato: user_id=$UID_NEW | jwt=$([ -n "$JWT" ] && echo OK || echo FALHOU)"

AI_RES=$(curl -sS -m 35 -X POST "$TARGET_SUPABASE_URL/functions/v1/brisa-web-chat" \
  -H "apikey: $TARGET_SUPABASE_ANON_KEY" \
  -H "Authorization: Bearer $JWT" \
  -H "Content-Type: application/json" \
  -d '{"messages":[{"role":"user","content":"Ola Brisa, como funciona a teleconsulta medica?"}]}')
echo "  2) Resposta AO VIVO Google Gemini (brisa-web-chat):"
echo "$AI_RES" | head -c 350; echo ""

MP_RES=$(curl -sS -m 35 -X POST "$TARGET_SUPABASE_URL/functions/v1/mp-checkout" \
  -H "apikey: $TARGET_SUPABASE_ANON_KEY" \
  -H "Authorization: Bearer $JWT" \
  -H "Content-Type: application/json" \
  -d "{\"sku\":\"orientacao_tecnica\",\"method\":\"pix\",\"payer\":{\"email\":\"$EMAIL\",\"first_name\":\"Paciente\",\"last_name\":\"Teste\"}}")
echo "  3) Resposta AO VIVO Mercado Pago Pix (mp-checkout):"
echo "$MP_RES" | jq -c '{ok, payment_id, status, amount, has_qr_code: (.qr_code != null and (.qr_code | length) > 20), error}' 2>/dev/null || echo "$MP_RES" | head -c 350

echo "=== 3. LIMPEZA DO USUARIO DE TESTE ==="
curl -sS -X DELETE "$TARGET_SUPABASE_URL/auth/v1/admin/users/$UID_NEW" \
  -H "apikey: $TARGET_SUPABASE_SERVICE_KEY" \
  -H "Authorization: Bearer $TARGET_SUPABASE_SERVICE_KEY" > /dev/null
echo "  Usuario de teste removido."
