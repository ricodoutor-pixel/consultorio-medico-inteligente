#!/usr/bin/env bash
set -uo pipefail

source /root/pyr-migration-export/.target.env

psql "$TARGET_DB_URL" << 'SQL'
SELECT 
    'auth.users' AS table_name, count(*) AS row_count FROM auth.users
UNION ALL
SELECT 'auth.identities', count(*) FROM auth.identities
UNION ALL
SELECT 'profiles', count(*) FROM public.profiles
UNION ALL
SELECT 'doctors', count(*) FROM public.doctors
UNION ALL
SELECT 'doctors_public (view)', count(*) FROM public.doctors_public
UNION ALL
SELECT 'doctor_kyc_documents', count(*) FROM public.doctor_kyc_documents
UNION ALL
SELECT 'doctor_wallets', count(*) FROM public.doctor_wallets
UNION ALL
SELECT 'doctor_availability', count(*) FROM public.doctor_availability
UNION ALL
SELECT 'doctor_availability_rules', count(*) FROM public.doctor_availability_rules
UNION ALL
SELECT 'orientacao_tecnica_orders', count(*) FROM public.orientacao_tecnica_orders
UNION ALL
SELECT 'ot_messages', count(*) FROM public.ot_messages
UNION ALL
SELECT 'ot_reports', count(*) FROM public.ot_reports
UNION ALL
SELECT 'avaliacoes_orientacao', count(*) FROM public.avaliacoes_orientacao
UNION ALL
SELECT 'appointments', count(*) FROM public.appointments
UNION ALL
SELECT 'user_roles', count(*) FROM public.user_roles
UNION ALL
SELECT 'leads_contatos', count(*) FROM public.leads_contatos
UNION ALL
SELECT 'brisa_unified_conversations', count(*) FROM public.brisa_unified_conversations
UNION ALL
SELECT 'brisa_unified_contacts', count(*) FROM public.brisa_unified_contacts;
SQL
