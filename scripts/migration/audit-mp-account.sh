#!/usr/bin/env bash
set -uo pipefail
source /root/pyr-migration-export/.target.env

echo "=== 1. SEGREDOS MP ATUAIS EM wodtrijccrliolbsvtyk (SO NOMES) ==="
curl -sS -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" \
  "https://api.supabase.com/v1/projects/wodtrijccrliolbsvtyk/secrets" | jq -r '.[].name' | grep -iE 'MP_|MERCADO' | sort

echo "=== 2. ASSINATURAS ATIVAS DE MEDICOS NO BANCO ==="
psql "$TARGET_DB_URL" -At -F'|' -c "
SELECT plan_tier, count(*) FROM public.doctors GROUP BY 1 ORDER BY 2 DESC;"

echo "=== 3. REGISTROS EM payment_services ==="
psql "$TARGET_DB_URL" -At -F'|' -c "
SELECT code, display_name, amount_brl, descriptor, recurring, active FROM public.payment_services ORDER BY code;" 2>&1 || echo "sem tabela payment_services"
