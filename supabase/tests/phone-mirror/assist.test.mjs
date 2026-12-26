// Assistência do Claude: recurso desligado por padrão, consentimento só do celular e conferido a cada imagem.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { openTestDatabase } from "./db.mjs";

let db;
before(async () => { db = await openTestDatabase(); });
after(async () => { await db.close(); });
const BRIDGE = "https://ponte.exemplo.test/functions/v1/mirror-assist";
const enable = (url = BRIDGE) => db.pool.query("INSERT INTO vault.secrets_plain VALUES ('MIRROR_ASSIST_URL', $1)", [url]);
const disable = () => db.pool.query("DELETE FROM vault.secrets_plain WHERE name = 'MIRROR_ASSIST_URL'");

async function paired(who) {
  who ??= await db.person({ doctor: true });
  const s = await db.rpc(who, "phone_mirror_create");
  const phone = await db.rpc(null, "phone_mirror_claim", { p_code: s.code });
  return {
    who, id: s.session, phone,
    consent: p_granted => db.rpc(null, "phone_mirror_device_assist", { p_session: phone.session, p_secret: phone.secret, p_granted }),
    ask: (as = who) => db.rpc(as, "phone_mirror_host_assist", { p_session: s.session }),
    poll: () => db.rpc(who, "phone_mirror_host_poll", { p_session: s.session }),
    end: () => db.rpc(who, "phone_mirror_host_end", { p_session: s.session }),
  };
}

test("recurso desligado: o celular nem oferece, não há como consentir e nada é liberado", async () => {
  const p = await paired();
  assert.equal(p.phone.assist_available, false);
  assert.equal((await p.poll()).assist_available, false);
  assert.equal((await p.consent(true)).error, "assist_unavailable");
  assert.equal((await p.ask()).error, "assist_unavailable");
  // Endereço sem HTTPS equivale a desligado: a imagem nunca iria sem cifra.
  await enable("http://ponte.exemplo.test");
  try { assert.equal((await p.poll()).assist_available, false); } finally { await disable(); }
});

test("transmitir a tela não autoriza o Claude; só o celular autoriza, e retirar vale na hora", async () => {
  await enable();
  try {
    const p = await paired();
    assert.equal(p.phone.assist_available, true);
    assert.equal((await p.poll()).assist, false);
    assert.equal((await p.poll()).assist_url, undefined);
    assert.equal((await p.ask()).error, "assist_not_authorized");
    assert.equal((await p.consent(true)).assist, true);
    assert.equal((await p.poll()).assist, true);
    assert.equal((await p.poll()).assist_url, BRIDGE);
    const seenByPhone = await db.rpc(null, "phone_mirror_device_poll", { p_session: p.id, p_secret: p.phone.secret });
    assert.equal(seenByPhone.assist, true);
    assert.equal(seenByPhone.assist_url, undefined);
    assert.deepEqual(await p.ask(), { ok: true, remaining: 29 });
    assert.equal((await p.consent(false)).assist, false);
    assert.equal((await p.ask()).error, "assist_not_authorized");
    // Desligar o recurso no servidor também vale para quem já tinha consentido.
    await p.consent(true);
    await disable();
    assert.equal((await p.ask()).error, "assist_unavailable");
    assert.deepEqual([(await p.poll()).assist, (await p.poll()).assist_url], [false, undefined]);
    await enable();
    await p.end();
    assert.equal((await p.ask()).error, "not_paired");
    const { rows } = await db.pool.query("SELECT assist_consent_at FROM public.phone_mirror_sessions WHERE id = $1", [p.id]);
    assert.equal(rows[0].assist_consent_at, null);
  } finally { await disable(); }
});

test("outra conta, outro login ou o próprio celular não conseguem liberar uma imagem", async () => {
  await enable();
  try {
    const p = await paired();
    await p.consent(true);
    assert.equal((await p.ask(await db.person({ doctor: true }))).error, "not_found");
    const otherLogin = { sub: p.who.sub, login: crypto.randomUUID() };
    await db.pool.query("INSERT INTO auth.sessions VALUES ($1, $2)", [otherLogin.login, otherLogin.sub]);
    assert.equal((await p.ask(otherLogin)).error, "not_found");
    await assert.rejects(db.rpc(null, "phone_mirror_host_assist", { p_session: p.id }), /permission denied/);
  } finally { await disable(); }
});

test("limite por sessão e por dia, inclusive com pedidos simultâneos", async () => {
  await enable();
  try {
    const p = await paired();
    await p.consent(true);
    await db.pool.query("UPDATE public.phone_mirror_sessions SET assist_count = 28 WHERE id = $1", [p.id]);
    const burst = await Promise.all(Array.from({ length: 8 }, () => p.ask()));
    assert.equal(burst.filter(r => r.ok).length, 2, "28 usados: só cabem mais 2");
    assert.equal(burst.filter(r => r.error === "assist_limit").length, 6);
    const again = await paired(p.who);
    await again.consent(true);
    assert.equal((await again.ask()).ok, true, "sessão nova, ainda dentro do dia");
    await db.pool.query("UPDATE public.phone_mirror_sessions SET assist_count = 100 WHERE id = $1", [p.id]);
    assert.equal((await again.ask()).error, "assist_limit");
  } finally { await disable(); }
});
