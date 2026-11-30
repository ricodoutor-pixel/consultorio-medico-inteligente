#!/usr/bin/env bash
set -uo pipefail

echo "=== FILE COUNT PER BUCKET IN BACKUP ==="
grep "^COPY storage\.objects " -A 1000 /root/pyr-migration-export/storage_objects.sql | grep -v "^COPY" | grep -v "^\\\." | awk -F'\t' '{print $2}' | sort | uniq -c
