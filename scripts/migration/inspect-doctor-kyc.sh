#!/usr/bin/env bash
set -uo pipefail

source /root/pyr-migration-export/.target.env
psql "$TARGET_DB_URL" -c "\d public.doctor_kyc_documents"
psql "$TARGET_DB_URL" -c "SELECT * FROM public.doctor_kyc_documents LIMIT 2;"

