#!/usr/bin/env bash
set -euo pipefail

set -a
source /root/pyr-migration-export/.target.env
set +a

psql "$TARGET_DB_URL" -v ON_ERROR_STOP=1 -c "
UPDATE public.payment_services SET active = true WHERE code = 'teste_mp_conta_nova';
"

node - <<'EOF'
const fs = require("fs");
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
  if (!candidate) throw new Error("No user found");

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
  if (!jwt) throw new Error("No JWT");

  // 1) Pix R$ 1,00 (Teste — Planta y Raiz)
  const r1 = await fetch(`${url}/functions/v1/mp-checkout`, {
    method: "POST",
    headers: { apikey: anonKey, Authorization: `Bearer ${jwt}`, "Content-Type": "application/json" },
    body: JSON.stringify({ sku: "teste_mp_conta_nova", payment_method: "pix" })
  });
  const d1 = await r1.json();
  console.log("PIX_TESTE_1BRL:", JSON.stringify({
    httpStatus: r1.status,
    success: d1.success,
    payment_id: d1.payment_id,
    amount: d1.amount,
    description: d1.description,
    external_reference: d1.external_reference,
    has_qr_code: Boolean(d1.qr_code),
    has_qr_base64: Boolean(d1.qr_code_base64),
    qr_code: d1.qr_code || null,
    error: d1.error || null,
    mp_message: d1.mp_message || null,
    mp_causes: d1.mp_causes || null
  }));
  if (d1.qr_code_base64) {
    fs.writeFileSync("/tmp/pix_teste_1brl.png", Buffer.from(d1.qr_code_base64, "base64"));
  }

  // 2) Pix R$ 30,00 (Orientação Técnica — sem pagar)
  const r30 = await fetch(`${url}/functions/v1/mp-checkout`, {
    method: "POST",
    headers: { apikey: anonKey, Authorization: `Bearer ${jwt}`, "Content-Type": "application/json" },
    body: JSON.stringify({ sku: "orientacao_tecnica", payment_method: "pix" })
  });
  const d30 = await r30.json();
  console.log("PIX_OT_30BRL:", JSON.stringify({
    httpStatus: r30.status,
    success: d30.success,
    payment_id: d30.payment_id,
    amount: d30.amount,
    description: d30.description,
    external_reference: d30.external_reference,
    has_qr_code: Boolean(d30.qr_code),
    has_qr_base64: Boolean(d30.qr_code_base64),
    error: d30.error || null,
    mp_message: d30.mp_message || null
  }));

  // 3) Pix R$ 150,00 (Consulta por Vídeo — sem pagar)
  const r150 = await fetch(`${url}/functions/v1/mp-checkout`, {
    method: "POST",
    headers: { apikey: anonKey, Authorization: `Bearer ${jwt}`, "Content-Type": "application/json" },
    body: JSON.stringify({ sku: "consulta_video", payment_method: "pix" })
  });
  const d150 = await r150.json();
  console.log("PIX_VIDEO_150BRL:", JSON.stringify({
    httpStatus: r150.status,
    success: d150.success,
    payment_id: d150.payment_id,
    amount: d150.amount,
    description: d150.description,
    external_reference: d150.external_reference,
    has_qr_code: Boolean(d150.qr_code),
    has_qr_base64: Boolean(d150.qr_code_base64),
    error: d150.error || null,
    mp_message: d150.mp_message || null
  }));

  // Clean up test pending OT order so it doesn't pollute user/recovery
  if (d30.external_reference) {
    fs.writeFileSync("/tmp/test_ot_ref.txt", String(d30.external_reference));
  }
}
main().catch(e => { console.error(e); process.exit(1); });
EOF

if [ -f /tmp/test_ot_ref.txt ]; then
  OT_REF=$(cat /tmp/test_ot_ref.txt)
  psql "$TARGET_DB_URL" -v ON_ERROR_STOP=1 -c "UPDATE public.orientacao_tecnica_orders SET status = 'expired', updated_at = now() WHERE external_reference = '$OT_REF' AND status = 'pending';"
  rm -f /tmp/test_ot_ref.txt
fi

psql "$TARGET_DB_URL" -v ON_ERROR_STOP=1 -c "
UPDATE public.payment_services SET active = false WHERE code = 'teste_mp_conta_nova';
SELECT code, display_name, amount_brl, active FROM public.payment_services WHERE code = 'teste_mp_conta_nova';
"
