#!/usr/bin/env bash
set -uo pipefail

echo "=== CHECKING ORIGINAL PRESCRIPTIONS IN DUMP ==="
sed -n '166144,/^\\\./p' /root/pyr-migration-export/public_data.sql | head -n 10

echo "=== CHECKING ORIGINAL APPOINTMENTS IN DUMP ==="
sed -n '8132,/^\\\./p' /root/pyr-migration-export/public_data.sql | head -n 10

echo "=== CHECKING ORIGINAL OT_ORDERS IN DUMP ==="
grep -A 3 "^COPY public\.orientacao_tecnica_orders " /root/pyr-migration-export/public_data.sql || true

echo "=== CHECKING ORIGINAL CONSULTATION_CHATS IN DUMP ==="
grep -A 3 "^COPY public\.consultation_chats " /root/pyr-migration-export/public_data.sql || true
