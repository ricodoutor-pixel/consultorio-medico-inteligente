#!/usr/bin/env bash
set -uo pipefail
source /root/pyr-migration-export/.target.env
echo "=== NOVOS USUARIOS DESDE 28/11/2026 ==="
psql "$TARGET_DB_URL" -At -F'|' -c "
SELECT u.email, COALESCE(p.full_name,''), to_char(u.created_at,'DD/MM/YYYY HH24:MI'),
       EXISTS(SELECT 1 FROM public.doctors d WHERE d.user_id=u.id) AS tem_medico
FROM auth.users u
LEFT JOIN public.profiles p ON p.id=u.id
WHERE u.created_at >= '2026-11-28'
ORDER BY u.created_at DESC;"
