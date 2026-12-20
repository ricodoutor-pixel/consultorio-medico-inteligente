#!/usr/bin/env bash
set -uo pipefail
source /root/pyr-migration-export/.target.env
echo "=== objetos por bucket no destino ==="
psql "$TARGET_DB_URL" -At -c "select bucket_id, count(*) from storage.objects group by 1 order by 1;"
echo "=== baixa 3 documentos reais ==="
for p in d878fcea-84d9-46db-a828-2347328e9c48/crm_front.jpg 8e818411-c1ec-425d-8edf-81e2d4f21024/cpf_doc.pdf 7eb1d705-ec87-4379-a4ba-eca03dfcab15/icp_brasil.jpeg; do
  curl -sS -m 30 -o /tmp/chk.bin -w "$p -> HTTP %{http_code}, %{size_download} bytes\n" -H "apikey: $TARGET_SUPABASE_SERVICE_KEY" -H "Authorization: Bearer $TARGET_SUPABASE_SERVICE_KEY" "$TARGET_SUPABASE_URL/storage/v1/object/doctor-kyc-documents/$p"
done
echo "=== documentos KYC na tabela sem arquivo no storage ==="
psql "$TARGET_DB_URL" -At -c "select count(*) from public.doctor_kyc_documents d where not exists (select 1 from storage.objects o where o.bucket_id='doctor-kyc-documents' and o.name=d.storage_path);"
