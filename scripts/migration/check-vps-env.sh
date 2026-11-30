#!/usr/bin/env bash
set -uo pipefail

echo "=== CHECKING VPS APP ENV KEYS ==="
if [ -f /opt/plantayraiz/.env ]; then
  grep -E '^SUPABASE|^SERVICE' /opt/plantayraiz/.env | awk -F'=' '{print $1}'
else
  echo "No .env in /opt/plantayraiz"
fi
