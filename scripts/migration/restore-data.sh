#!/usr/bin/env bash
set -uo pipefail

source /root/pyr-migration-export/.target.env

echo "=== PREPARING DATA RESTORE SCRIPT ==="
cat << 'PRE' > /root/pyr-migration-export/do_data_restore.sql
SET statement_timeout = 0;
SET lock_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SET check_function_bodies = false;
SET row_security = off;
SET session_replication_role = 'replica';
PRE

# Strip \restrict from public_data.sql
grep -vE '^\\restrict' /root/pyr-migration-export/public_data.sql >> /root/pyr-migration-export/do_data_restore.sql

cat << 'POST' >> /root/pyr-migration-export/do_data_restore.sql
SET session_replication_role = 'origin';

-- Reset sequences to prevent duplicate key errors on future inserts
DO $$
DECLARE
  rec RECORD;
  seq_name TEXT;
  max_val BIGINT;
BEGIN
  FOR rec IN
    SELECT c.table_schema, c.table_name, c.column_name,
           pg_get_serial_sequence(quote_ident(c.table_schema) || '.' || quote_ident(c.table_name), c.column_name) AS seq
    FROM information_schema.columns c
    WHERE c.table_schema = 'public'
      AND c.column_default LIKE 'nextval(%'
  LOOP
    IF rec.seq IS NOT NULL THEN
      EXECUTE format('SELECT COALESCE(MAX(%I), 0) + 1 FROM %I.%I', rec.column_name, rec.table_schema, rec.table_name) INTO max_val;
      EXECUTE format('SELECT setval(%L, %s, false)', rec.seq, max_val);
    END IF;
  END LOOP;
END $$;
POST

echo "=== EXECUTING DATA RESTORE (COPY 224 TABLES) ==="
psql "$TARGET_DB_URL" -f /root/pyr-migration-export/do_data_restore.sql 2>&1 | tail -n 35

echo "=== VERIFYING RESTORED DATA IN TARGET ==="
psql "$TARGET_DB_URL" << 'SQL'
SELECT 'doctors' AS entity, count(*) AS total FROM public.doctors
UNION ALL
SELECT 'profiles', count(*) FROM public.profiles
UNION ALL
SELECT 'user_roles', count(*) FROM public.user_roles
UNION ALL
SELECT 'appointments', count(*) FROM public.appointments
UNION ALL
SELECT 'prescriptions', count(*) FROM public.prescriptions
UNION ALL
SELECT 'ot_orders', count(*) FROM public.ot_orders
UNION ALL
SELECT 'consultation_chats', count(*) FROM public.consultation_chats
UNION ALL
SELECT 'doctor_schedules', count(*) FROM public.doctor_schedules
UNION ALL
SELECT 'doctor_subscriptions', count(*) FROM public.doctor_subscriptions
UNION ALL
SELECT 'doctor_wallets', count(*) FROM public.doctor_wallets
UNION ALL
SELECT 'auth.users', count(*) FROM auth.users
UNION ALL
SELECT 'auth.identities', count(*) FROM auth.identities;
SQL
