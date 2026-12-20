#!/usr/bin/env bash
set -uo pipefail
source /root/pyr-migration-export/.target.env
echo "=== TODOS OS REGISTROS EM public.doctors (mais recentes primeiro) ==="
psql "$TARGET_DB_URL" -At -F'|' -c "
SELECT
  COALESCE(p.full_name, dp.full_name, '(sem nome)') AS full_name,
  COALESCE(d.crm, '') AS crm,
  COALESCE(d.crm_state, '') AS crm_state,
  COALESCE(d.specialty, '') AS specialty,
  COALESCE(d.is_verified::text, 'false') AS is_verified,
  COALESCE(dp.kyc_docs_count::text, '0') AS kyc_docs,
  to_char(d.created_at, 'YYYY-MM-DD') AS criado
FROM public.doctors d
LEFT JOIN public.profiles p ON p.id = d.user_id
LEFT JOIN public.doctors_public dp ON dp.id = d.id
ORDER BY d.created_at DESC;"
