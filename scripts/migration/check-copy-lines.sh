#!/usr/bin/env bash
set -uo pipefail

echo "=== CHECKING PROFILES IN public_data.sql ==="
grep -n "^COPY public\.profiles " /root/pyr-migration-export/public_data.sql || echo "profiles not found"

echo "=== CHECKING DOCTORS IN public_data.sql ==="
grep -n "^COPY public\.doctors " /root/pyr-migration-export/public_data.sql || echo "doctors not found"

echo "=== CHECKING APPOINTMENTS IN public_data.sql ==="
grep -n "^COPY public\.appointments " /root/pyr-migration-export/public_data.sql || echo "appointments not found"

echo "=== CHECKING PRESCRIPTIONS IN public_data.sql ==="
grep -n "^COPY public\.prescriptions " /root/pyr-migration-export/public_data.sql || echo "prescriptions not found"
