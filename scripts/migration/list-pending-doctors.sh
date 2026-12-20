#!/usr/bin/env bash
set -uo pipefail
source /root/pyr-migration-export/.target.env
echo "=== MEDICOS PENDENTES DE VERIFICACAO (is_verified = false) ==="
psql "$TARGET_DB_URL" -c "
SELECT full_name, crm, crm_state, specialty, kyc_docs_count, to_char(created_at, 'DD/MM/YYYY') AS cadastro
FROM public.doctors_public
WHERE is_verified = false
ORDER BY kyc_docs_count DESC, created_at ASC
LIMIT 15;"
