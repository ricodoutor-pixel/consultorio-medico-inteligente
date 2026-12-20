#!/usr/bin/env bash
set -euo pipefail

set -a
source /root/pyr-migration-export/.target.env
set +a

cd /opt/plantayraiz
git fetch origin main
git reset --hard origin/main
supabase functions deploy mp-checkout --remote=wodtrijccrliolbsvtyk --no-verify-jwt --use-api --yes

psql "$TARGET_DB_URL" -v ON_ERROR_STOP=1 -c "UPDATE public.payment_services SET active = true WHERE code = 'teste_mp_conta_nova';"

node - <<'EOF'
const url = process.env.TARGET_SUPABASE_URL || "https://wodtrijccrliolbsvtyk.supabase.co";
const serviceKey = process.env.TARGET_SUPABASE_SERVICE_KEY;
const anonKey = process.env.TARGET_SUPABASE_ANON_KEY || serviceKey;

async function main() {
  const usersRes = await fetch(`${url}/auth/v1/admin/users?per_page=50`, {
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` }
  });
  const usersData = await usersRes.json();
  const users = usersData.users || [];
  const candidate = users.find(u => u.email && !u.email.includes("plantayraiz")) || users[0];

  const linkRes = await fetch(`${url}/auth/v1/admin/generate_link`, {
    method: "POST",
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ type: "magiclink", email: candidate.email })
  });
  const linkData = await linkRes.json();
  const verifyRes = await fetch(`${url}/auth/v1/verify`, {
    method: "POST",
    headers: { apikey: anonKey, "Content-Type": "application/json" },
    body: JSON.stringify({ type: "magiclink", token_hash: linkData.hashed_token })
  });
  const jwt = (await verifyRes.json()).access_token;

  const pixRes = await fetch(`${url}/functions/v1/mp-checkout`, {
    method: "POST",
    headers: { apikey: anonKey, Authorization: `Bearer ${jwt}`, "Content-Type": "application/json" },
    body: JSON.stringify({ sku: "teste_mp_conta_nova", payment_method: "pix" })
  });
  const pixData = await pixRes.json();
  console.log("PIX_DIAG:", JSON.stringify({
    httpStatus: pixRes.status,
    success: pixData.success,
    payment_id: pixData.payment_id,
    amount: pixData.amount,
    description: pixData.description,
    external_reference: pixData.external_reference,
    has_qr_code: Boolean(pixData.qr_code),
    qr_code: pixData.qr_code || null,
    error: pixData.error || null,
    mp_status: pixData.mp_status || null,
    mp_code: pixData.mp_code || null,
    mp_message: pixData.mp_message || null,
    mp_causes: pixData.mp_causes || null
  }));
}
main().catch(e => { console.error(e); process.exit(1); });
EOF

psql "$TARGET_DB_URL" -v ON_ERROR_STOP=1 -c "UPDATE public.payment_services SET active = false WHERE code = 'teste_mp_conta_nova';"
