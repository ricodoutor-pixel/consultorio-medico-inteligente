#!/usr/bin/env bash
set -uo pipefail
source /root/pyr-migration-export/.target.env

echo "=== 1. CRIANDO BUCKETS FALTANTES ==="
mk() { # id public limit
  body="{\"id\":\"$1\",\"name\":\"$1\",\"public\":$2"
  [ -n "${3:-}" ] && body="$body,\"file_size_limit\":$3"
  body="$body}"
  r=$(curl -sS -X POST "$TARGET_SUPABASE_URL/storage/v1/bucket" -H "apikey: $TARGET_SUPABASE_SERVICE_KEY" -H "Authorization: Bearer $TARGET_SUPABASE_SERVICE_KEY" -H "Content-Type: application/json" -d "$body")
  echo "$1 -> $r"
}
mk btc-proofs false
mk experience-images true
mk master-reports false
mk medical-documents false 10000000
mk orientacao-tecnica false
mk pharmacy-kyc-documents false 10000000

echo "=== 2. EXTRAINDO POLITICAS storage DO BACKUP ==="
awk '
/^CREATE POLICY/ { buf=$0; inpol=1; if ($0 ~ /;[ \t\r]*$/) { print buf; inpol=0 } ; next }
inpol { buf=buf " " $0; if ($0 ~ /;[ \t\r]*$/) { print buf; inpol=0 } }
' /tmp/full_schema.sql | grep -E " ON storage\.(objects|buckets) " > /tmp/storage_policies.sql
wc -l /tmp/storage_policies.sql

echo "=== 3. APLICANDO (ignora as que ja existem) ==="
ok=0; skip=0; fail=0
while IFS= read -r line; do
  out=$(psql "$TARGET_DB_URL" -v ON_ERROR_STOP=1 -q -c "$line" 2>&1)
  if [ -z "$out" ]; then ok=$((ok+1)); elif echo "$out" | grep -q "already exists"; then skip=$((skip+1)); else fail=$((fail+1)); echo "FALHA: $(echo "$line" | cut -c1-80) -> $out"; fi
done < /tmp/storage_policies.sql
echo "criadas=$ok ja_existiam=$skip falharam=$fail"

echo "=== 4. RESULTADO ==="
psql "$TARGET_DB_URL" -At -c "select count(*) from pg_policies where schemaname='storage';"
psql "$TARGET_DB_URL" -At -c "select id, public from storage.buckets order by id;"
