#!/usr/bin/env bash
set -uo pipefail

source /root/pyr-migration-export/.target.env

echo "=== EXTRACTING PROFILES BLOCK ==="
sed -n '166160,/^\\\./p' /root/pyr-migration-export/public_data.sql > /root/pyr-migration-export/test_profiles.sql
echo "Lines in test_profiles: $(wc -l < /root/pyr-migration-export/test_profiles.sql)"

echo "=== RUNNING TEST IMPORT OF PROFILES ==="
psql "$TARGET_DB_URL" << 'SQL'
SET session_replication_role = 'replica';
\i /root/pyr-migration-export/test_profiles.sql
SET session_replication_role = 'origin';
SELECT count(*) AS total_profiles FROM public.profiles;
SQL

echo "=== EXTRACTING DOCTORS BLOCK ==="
sed -n '75378,/^\\\./p' /root/pyr-migration-export/public_data.sql > /root/pyr-migration-export/test_doctors.sql
echo "Lines in test_doctors: $(wc -l < /root/pyr-migration-export/test_doctors.sql)"

echo "=== RUNNING TEST IMPORT OF DOCTORS ==="
psql "$TARGET_DB_URL" << 'SQL'
SET session_replication_role = 'replica';
\i /root/pyr-migration-export/test_doctors.sql
SET session_replication_role = 'origin';
SELECT count(*) AS total_doctors FROM public.doctors;
SQL
