#!/usr/bin/env bash
set -uo pipefail
source /root/pyr-migration-export/.target.env

echo "=== 1. CORRIGINDO FUNCOES COM URL ANTIGA ==="
for fn in email_queue_wake email_queue_dispatch release_appointment_payout_on_rating trigger_brisa_social_post; do
  psql "$TARGET_DB_URL" -At -c "select pg_get_functiondef(p.oid) from pg_proc p where p.proname='$fn' and p.pronamespace in ('public'::regnamespace,'public'::regnamespace) limit 1;" > /tmp/fn_$fn.sql
  if [ ! -s /tmp/fn_$fn.sql ]; then
    psql "$TARGET_DB_URL" -At -c "select pg_get_functiondef(p.oid) from pg_proc p where p.proname='$fn' limit 1;" > /tmp/fn_$fn.sql
  fi
  sed -i 's/shmbwdjuddvquszwkvuq/wodtrijccrliolbsvtyk/g' /tmp/fn_$fn.sql
  psql "$TARGET_DB_URL" -v ON_ERROR_STOP=1 -q -f /tmp/fn_$fn.sql && echo "OK $fn"
done
psql "$TARGET_DB_URL" -At -c "select count(*) from pg_proc where prosrc ilike '%shmbwdjuddvquszwkvuq%';"

echo "=== 2. POLITICAS DO STORAGE (backup x destino) ==="
grep -c "ON storage.objects" /tmp/full_schema.sql 2>/dev/null
psql "$TARGET_DB_URL" -At -c "select count(*) from pg_policies where schemaname='storage';"

echo "=== 3. CADASTRO REAL (signup publico) ==="
EMAIL="auditoria.$(date +%s)@example.com"
PASS="Aud!$(date +%s%N | head -c 10)"
SU=$(curl -sS -X POST "$TARGET_SUPABASE_URL/auth/v1/signup" -H "apikey: $TARGET_SUPABASE_ANON_KEY" -H "Content-Type: application/json" -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS\",\"data\":{\"full_name\":\"Auditoria Migracao\"}}")
UID_NEW=$(echo "$SU" | jq -r '.user.id // .id // empty')
echo "signup -> user id: ${UID_NEW:-FALHOU}"; echo "$SU" | jq -c '{error, msg, error_code}' 2>/dev/null
sleep 2
psql "$TARGET_DB_URL" -At -c "select 'profile_criado=' || count(*) from public.profiles where id='$UID_NEW';"
psql "$TARGET_DB_URL" -At -c "select 'email_confirmado=' || (email_confirmed_at is not null) from auth.users where id='$UID_NEW';"
LG=$(curl -sS -X POST "$TARGET_SUPABASE_URL/auth/v1/token?grant_type=password" -H "apikey: $TARGET_SUPABASE_ANON_KEY" -H "Content-Type: application/json" -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS\"}")
echo "login -> $(echo "$LG" | jq -r 'if .access_token then "OK" else (.error_description // .msg // "FALHOU") end')"
curl -sS -X DELETE "$TARGET_SUPABASE_URL/auth/v1/admin/users/$UID_NEW" -H "apikey: $TARGET_SUPABASE_SERVICE_KEY" -H "Authorization: Bearer $TARGET_SUPABASE_SERVICE_KEY" > /dev/null
psql "$TARGET_DB_URL" -At -c "select 'sobrou_profile=' || count(*) from public.profiles where id='$UID_NEW';"
