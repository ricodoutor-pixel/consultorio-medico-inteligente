#!/usr/bin/env bash
set -uo pipefail

source /root/pyr-migration-export/.target.env

echo "URL: $TARGET_SUPABASE_URL"
echo "ANON_LEN: ${#TARGET_SUPABASE_ANON_KEY}"
echo "TARGET_ANON_KEY=$TARGET_SUPABASE_ANON_KEY"
