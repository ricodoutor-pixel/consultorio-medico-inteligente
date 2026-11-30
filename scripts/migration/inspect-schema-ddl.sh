#!/usr/bin/env bash
set -euo pipefail

echo "=== FIRST 50 LINES OF public_schema.sql ==="
head -n 50 /root/pyr-migration-export/public_schema.sql

echo "=== CHECKING CREATE TABLE STATEMENTS ==="
grep "^CREATE TABLE public\." /root/pyr-migration-export/public_schema.sql | head -n 20
