#!/usr/bin/env bash
set -uo pipefail

echo "=== STORAGE OBJECTS (BUCKET AND NAME) ==="
grep -vE '^\\|^--|^SET|^SELECT' /root/pyr-migration-export/storage_objects.sql | awk -F'\t' '{print $2, $3}' | sort | uniq -c
