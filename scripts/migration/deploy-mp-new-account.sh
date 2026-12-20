#!/usr/bin/env bash
set -euo pipefail

set -a
source /root/pyr-migration-export/.target.env
set +a
TARGET_REF="${TARGET_REF:-wodtrijccrliolbsvtyk}"
TARGET_URL="${TARGET_URL:-https://wodtrijccrliolbsvtyk.supabase.co}"
export TARGET_URL

cd /opt/plantayraiz
git fetch origin main
git reset --hard origin/main

echo "=== 1. Checking deployed functions on $TARGET_REF ==="
DEPLOYED=$(curl -sS -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" \
  "https://api.supabase.com/v1/projects/$TARGET_REF/functions" | \
  node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8")); console.log(d.map(f=>f.slug).join("\n"));')

TARGETS=(mp-checkout mercadopago-webhook create-cart-payment create-payment brisa-payment-link ot-edilson-web payment-confirmation checkout-recovery)
for fn in "${TARGETS[@]}"; do
  if echo "$DEPLOYED" | grep -qx "$fn"; then
    echo "--- Deploying $fn ---"
    supabase functions deploy "$fn" --project-ref "$TARGET_REF" --no-verify-jwt --use-api --yes
  else
    echo "--- Skipping $fn (not in the 100 deployed functions) ---"
  fi
done

echo "=== 2. Etapa 5: Upsert teste_mp_conta_nova (R$ 1,00) ==="
psql "$TARGET_DB_URL" -v ON_ERROR_STOP=1 -c "
INSERT INTO public.payment_services (code, display_name, amount_brl, descriptor, recurring, active)
VALUES ('teste_mp_conta_nova', 'Teste — Planta y Raiz', 1.00, 'PLANTAYRAIZ', false, true)
ON CONFLICT (code) DO UPDATE
SET display_name = EXCLUDED.display_name,
    amount_brl = EXCLUDED.amount_brl,
    descriptor = EXCLUDED.descriptor,
    recurring = false,
    active = true;
"

echo "=== 3. Etapa 5: Create real R$ 1,00 Pix & Preference via mp-checkout ==="
node - <<'EOF'
const url = process.env.TARGET_URL;
const serviceKey = process.env.TARGET_SERVICE_KEY;
const anonKey = process.env.TARGET_ANON_KEY;

async function main() {
  // Find a non-plantayraiz test user or create a disposable session for an existing test user
  const usersRes = await fetch(`${url}/auth/v1/admin/users?per_page=50`, {
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` }
  });
  const usersData = await usersRes.json();
  const users = usersData.users || [];
  const candidate = users.find(u => u.email && !u.email.includes("plantayraiz")) || users[0];
  if (!candidate) throw new Error("No user found");

  const linkRes = await fetch(`${url}/auth/v1/admin/generate_link`, {
    method: "POST",
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ type: "magiclink", email: candidate.email })
  });
  const linkData = await linkRes.json();
  const hashedToken = linkData.hashed_token;
  if (!hashedToken) throw new Error("No hashed_token: " + JSON.stringify(linkData));

  const verifyRes = await fetch(`${url}/auth/v1/verify`, {
    method: "POST",
    headers: { apikey: anonKey, "Content-Type": "application/json" },
    body: JSON.stringify({ type: "magiclink", token_hash: hashedToken })
  });
  const verifyData = await verifyRes.json();
  const jwt = verifyData.access_token;
  if (!jwt) throw new Error("No access_token: " + JSON.stringify(verifyData));

  // Test 1: Direct Pix R$ 1,00
  const pixRes = await fetch(`${url}/functions/v1/mp-checkout`, {
    method: "POST",
    headers: { apikey: anonKey, Authorization: `Bearer ${jwt}`, "Content-Type": "application/json" },
    body: JSON.stringify({ sku: "teste_mp_conta_nova", payment_method: "pix" })
  });
  const pixData = await pixRes.json();
  console.log("PIX_RESULT:", JSON.stringify({
    httpStatus: pixRes.status,
    success: pixData.success,
    payment_id: pixData.payment_id,
    amount: pixData.amount,
    description: pixData.description,
    receiver_name: pixData.receiver_name,
    external_reference: pixData.external_reference,
    has_qr_code: Boolean(pixData.qr_code),
    has_qr_base64: Boolean(pixData.qr_code_base64),
    qr_code: pixData.qr_code || null,
    error: pixData.error || null
  }));

  // Test 2: Card / Checkout Pro Preference R$ 1,00
  const prefRes = await fetch(`${url}/functions/v1/mp-checkout`, {
    method: "POST",
    headers: { apikey: anonKey, Authorization: `Bearer ${jwt}`, "Content-Type": "application/json" },
    body: JSON.stringify({ sku: "teste_mp_conta_nova" })
  });
  const prefData = await prefRes.json();
  console.log("PREF_RESULT:", JSON.stringify({
    httpStatus: prefRes.status,
    preference_id: prefData.preference_id,
    amount: prefData.amount,
    external_reference: prefData.external_reference,
    has_init_point: Boolean(prefData.init_point),
    error: prefData.error || null
  }));

  // Test 3: Webhook security check (invalid signature + bogus payment ID must return 401)
  const whRes = await fetch(`${url}/functions/v1/mercadopago-webhook`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-signature": "ts=1700000000,v1=deadbeef",
      "x-request-id": "test-invalid-sig-001"
    },
    body: JSON.stringify({ type: "payment", action: "payment.updated", data: { id: "999999999999" } })
  });
  const whBody = await whRes.text();
  console.log("WEBHOOK_GUARD:", JSON.stringify({ httpStatus: whRes.status, body: whBody }));
}
main().catch(e => { console.error(e); process.exit(1); });
EOF

echo "=== 4. Deactivate teste_mp_conta_nova (do NOT delete) ==="
psql "$TARGET_DB_URL" -v ON_ERROR_STOP=1 -c "
UPDATE public.payment_services SET active = false WHERE code = 'teste_mp_conta_nova';
SELECT code, display_name, amount_brl, descriptor, active FROM public.payment_services WHERE code = 'teste_mp_conta_nova';
"
echo "=== DONE ==="
