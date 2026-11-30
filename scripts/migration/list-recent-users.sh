#!/usr/bin/env bash
set -uo pipefail

source /root/pyr-migration-export/.target.env
psql "$TARGET_DB_URL" -c "SELECT id, email, confirmed_at, last_sign_in_at FROM auth.users ORDER BY created_at DESC LIMIT 10;"
