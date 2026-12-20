#!/usr/bin/env bash
set -uo pipefail
echo "=== LIVE SITEMAP CHECK ==="
curl -sS https://plantayraiz.com.br/sitemap.xml | grep -i "farmacias-parceiras" || echo "STILL_OLD_BUILD"
echo "=== LIVE /farmacias-parceiras TITLE CHECK ==="
curl -sS https://plantayraiz.com.br/farmacias-parceiras | grep -oi "<title>[^<]*</title>" | head -n 1
echo "=== BREVO ACCOUNT CHECK ==="
set -a
source /opt/plantayraiz/.env 2>/dev/null || true
set +a
curl -sS -H "api-key: $BREVO_API_KEY" https://api.brevo.com/v3/account | node -e '
  const d = JSON.parse(require("fs").readFileSync(0,"utf8"));
  console.log("email:", d.email, "| plans:", (d.plan||[]).map(p => `${p.type}:${p.credits}`).join(", "));
'
