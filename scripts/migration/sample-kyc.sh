#!/usr/bin/env bash
set -uo pipefail

echo "=== SAMPLE DOCTOR KYC DOCUMENTS PATHS ==="
grep -vE '^\\|^--|^SET|^SELECT' /root/pyr-migration-export/storage_objects.sql | grep "doctor-kyc-documents" | awk -F'\t' '{print $3}' | head -n 10
