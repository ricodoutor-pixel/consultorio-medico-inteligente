#!/usr/bin/env bash
set -uo pipefail
source /root/pyr-migration-export/.target.env
for f in mp-health-check brisa-health-check; do
  echo "=== $f ==="
  curl -sS -m 40 -X POST "$TARGET_SUPABASE_URL/functions/v1/$f" -H "apikey: $TARGET_SUPABASE_ANON_KEY" -H "Authorization: Bearer $TARGET_SUPABASE_ANON_KEY" -H "Content-Type: application/json" -d '{}' | head -c 700; echo
done
echo "=== arquivos privados: existem no destino? ==="
curl -sS -m 20 -o /dev/null -w "kyc objeto real -> HTTP %{http_code}\n" -H "Authorization: Bearer $TARGET_SUPABASE_SERVICE_KEY" -H "apikey: $TARGET_SUPABASE_SERVICE_KEY" "$TARGET_SUPABASE_URL/storage/v1/object/doctor-kyc-documents/d878fcea-84d9-46db-a828-2347328e9c48/crm_front.jpg"
