#!/usr/bin/env bash
set -uo pipefail
source /root/pyr-migration-export/.target.env

echo "=== 1. GOOGLE OAUTH NO BANCO ANTIGO (shmbwdjuddvquszwkvuq) ==="
OLD_ANON="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNobWJ3ZGp1ZGR2cXVzendrdnVxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzIyOTE4MDksImV4cCI6MjA4Nzg2NzgwOX0.wGL0NQi2gKWyiC4L1ca1xxzSvEbvq2Uc8jvM7XOH9xQ"
curl -sS "https://shmbwdjuddvquszwkvuq.supabase.co/auth/v1/settings" -H "apikey: $OLD_ANON" | jq -c '{mailer_autoconfirm, external_google: .external.google, external_email: .external.email}'

echo "=== 2. FUNCOES DEPLOYADAS EM wodtrijccrliolbsvtyk ==="
curl -sS -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" \
  "https://api.supabase.com/v1/projects/wodtrijccrliolbsvtyk/functions" | jq -r '.[].slug' | sort > /tmp/deployed_fns.txt
echo "Total deployadas: $(wc -l < /tmp/deployed_fns.txt)"

echo "=== 3. FUNCOES INVOCADAS POR src/ QUE FALTAM EM wodtrijccrliolbsvtyk ==="
cd /opt/plantayraiz
grep -rhoE "functions\.invoke\(['\"][a-zA-Z0-9_-]+['\"]|functions/v1/[a-zA-Z0-9_-]+" src/ \
  | sed -E "s/functions\.invoke\(['\"]//; s/['\"]$//; s|functions/v1/||" \
  | sort -u > /tmp/frontend_fns.txt
echo "Total referenciadas em src/: $(wc -l < /tmp/frontend_fns.txt)"

comm -23 /tmp/frontend_fns.txt /tmp/deployed_fns.txt > /tmp/missing_frontend_fns.txt
echo "Faltam (e existem em supabase/functions/):"
while IFS= read -r fn; do
  [ -f "/opt/plantayraiz/supabase/functions/$fn/index.ts" ] && echo "  - $fn"
done < /tmp/missing_frontend_fns.txt
