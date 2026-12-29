// Pareamento: expiração, consumo único, um celular por QR, identidade e revogação.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { openTestDatabase, MIGRATION } from "./db.mjs";

let db, doctor;
const ANON = null;
before(async () => { db = await openTestDatabase(); });
after(async () => { await db.close(); });
const fresh = async () => { doctor = await db.person({ doctor: true, email: "medica@exemplo.test" }); return db.rpc(doctor, "phone_mirror_create"); };
const row = async id => (await db.pool.query("SELECT * FROM public.phone_mirror_sessions WHERE id = $1", [id])).rows[0];

test("só médico ativo ou administrador, com login válido, abre sessão", async () => {
  assert.equal((await db.rpc(await db.person(), "phone_mirror_create")).error, "not_allowed");
  assert.equal((await db.rpc(await db.person({ doctor: true, suspended: true }), "phone_mirror_create")).error, "not_allowed");
  const gone = await db.person({ doctor: true });
  await db.pool.query("DELETE FROM auth.sessions WHERE id = $1", [gone.login]);
  assert.equal((await db.rpc(gone, "phone_mirror_create")).error, "sign_in_required");
  assert.ok((await db.rpc(await db.person({ admin: true }), "phone_mirror_create")).session);
  await assert.rejects(db.rpc(ANON, "phone_mirror_create"), /permission denied/);
});

test("nem o código do QR nem a chave do celular ficam gravados", async () => {
  const s = await fresh();
  assert.match(s.code, /^[a-f0-9]{32}$/);
  assert.match(s.verify_code, /^\d{4}$/);
  const claim = await db.rpc(ANON, "phone_mirror_claim", { p_code: s.code });
  const dump = JSON.stringify(await row(s.session));
  assert.ok(!dump.includes(s.code) && !dump.includes(claim.secret));
});

test("o QR vale uma vez; reutilizar é recusado", async () => {
  const s = await fresh();
  const first = await db.rpc(ANON, "phone_mirror_claim", { p_code: s.code });
  assert.equal(first.session, s.session);
  assert.equal(first.verify_code, s.verify_code);
  assert.equal(first.owner, "me***@exemplo.test");
  assert.deepEqual(await db.rpc(ANON, "phone_mirror_claim", { p_code: s.code }), { error: "qr_invalid" });
});

test("20 celulares simultâneos no mesmo QR: exatamente um entra", async () => {
  for (let round = 0; round < 5; round++) {
    const s = await fresh();
    const results = await Promise.all(Array.from({ length: 20 }, () => db.rpc(ANON, "phone_mirror_claim", { p_code: s.code })));
    assert.equal(results.filter(r => r.secret).length, 1);
    assert.equal(results.filter(r => r.error === "qr_invalid").length, 19);
  }
});

test("QR vencido é recusado e aparece como vencido no computador", async () => {
  const s = await fresh();
  await db.pool.query("UPDATE public.phone_mirror_sessions SET pair_expires_at = now() - interval '1 second' WHERE id = $1", [s.session]);
  assert.equal((await db.rpc(ANON, "phone_mirror_claim", { p_code: s.code })).error, "qr_invalid");
  assert.deepEqual(await db.rpc(doctor, "phone_mirror_host_poll", { p_session: s.session }), { status: "ended", reason: "qr_expired" });
});

test("QR renovado invalida o anterior, mesmo já conectado", async () => {
  const s1 = await fresh();
  const phone = await db.rpc(ANON, "phone_mirror_claim", { p_code: s1.code });
  const s2 = await db.rpc(doctor, "phone_mirror_create");
  assert.deepEqual(await db.rpc(ANON, "phone_mirror_device_poll", { p_session: phone.session, p_secret: phone.secret }), { status: "ended", reason: "replaced" });
  const s3 = await db.rpc(doctor, "phone_mirror_create");
  assert.equal((await db.rpc(ANON, "phone_mirror_claim", { p_code: s2.code })).error, "qr_invalid");
  assert.ok((await db.rpc(ANON, "phone_mirror_claim", { p_code: s3.code })).secret);
});

test("dois pedidos de QR ao mesmo tempo deixam uma só sessão aberta", async () => {
  await fresh();
  const made = await Promise.all(Array.from({ length: 6 }, () => db.rpc(doctor, "phone_mirror_create")));
  assert.equal(made.filter(m => m.session).length, 6);
  const { rows } = await db.pool.query("SELECT count(*)::int n FROM public.phone_mirror_sessions WHERE owner_id = $1 AND status <> 'ended'", [doctor.sub]);
  assert.equal(rows[0].n, 1);
});

test("limite de sessões por hora", async () => {
  await fresh();
  for (let i = 0; i < 39; i++) assert.ok((await db.rpc(doctor, "phone_mirror_create")).session);
  assert.equal((await db.rpc(doctor, "phone_mirror_create")).error, "too_many_sessions");
});

test("outra conta, ou a mesma conta em outro login, não alcança a sessão", async () => {
  const s = await fresh();
  const other = await db.person({ doctor: true });
  const sameUserOtherLogin = { sub: doctor.sub, login: other.login };
  for (const who of [other, sameUserOtherLogin]) {
    assert.equal((await db.rpc(who, "phone_mirror_host_poll", { p_session: s.session })).error, "not_found");
    assert.equal((await db.rpc(who, "phone_mirror_host_end", { p_session: s.session })).error, "not_found");
    assert.equal((await db.rpc(who, "phone_mirror_host_send", { p_session: s.session, p_kind: "answer", p_payload: { sdp: "v=0", offer: 1 } })).error, "not_found");
  }
  await assert.rejects(db.rpc(ANON, "phone_mirror_host_poll", { p_session: s.session }), /permission denied/);
  assert.equal((await row(s.session)).status, "waiting");
});

test("chave de celular errada ou malformada é recusada em todas as funções", async () => {
  const s = await fresh();
  await db.rpc(ANON, "phone_mirror_claim", { p_code: s.code });
  for (const p_secret of ["0".repeat(64), "x", null]) {
    const id = { p_session: s.session, p_secret };
    assert.equal((await db.rpc(ANON, "phone_mirror_device_poll", id)).error, "not_found");
    assert.equal((await db.rpc(ANON, "phone_mirror_device_end", id)).error, "not_found");
    assert.equal((await db.rpc(ANON, "phone_mirror_device_assist", { ...id, p_granted: true })).error, "not_found");
    assert.equal((await db.rpc(ANON, "phone_mirror_device_send", { ...id, p_kind: "offer", p_payload: { sdp: "v=0" } })).error, "not_found");
  }
});

test("sair da conta derruba a sessão no servidor, antes e depois de parear", async () => {
  const waiting = await fresh();
  await db.pool.query("DELETE FROM auth.sessions WHERE id = $1", [doctor.login]);
  assert.equal((await db.rpc(ANON, "phone_mirror_claim", { p_code: waiting.code })).error, "qr_invalid");
  const s = await fresh();
  const phone = await db.rpc(ANON, "phone_mirror_claim", { p_code: s.code });
  await db.pool.query("DELETE FROM auth.sessions WHERE id = $1", [doctor.login]);
  assert.deepEqual(await db.rpc(ANON, "phone_mirror_device_poll", { p_session: phone.session, p_secret: phone.secret }), { status: "ended", reason: "signed_out" });
});

test("queda de rede de qualquer lado espera a volta por 2 minutos e depois encerra; nada fica ativo em silêncio", async () => {
  const silent = (column, seconds, session) => db.pool.query(`UPDATE public.phone_mirror_sessions SET ${column} = now() - make_interval(secs => $1) WHERE id = $2`, [seconds, session]);
  const a = await fresh();
  const phoneA = await db.rpc(ANON, "phone_mirror_claim", { p_code: a.code });
  const askA = () => db.rpc(ANON, "phone_mirror_device_poll", { p_session: phoneA.session, p_secret: phoneA.secret });
  await silent("host_seen_at", 125, a.session);
  assert.equal((await askA()).status, "paired");
  await silent("host_seen_at", 151, a.session);
  assert.equal((await askA()).reason, "computer_lost");
  const b = await fresh();
  await db.rpc(ANON, "phone_mirror_claim", { p_code: b.code });
  await silent("device_seen_at", 125, b.session);
  assert.equal((await db.rpc(doctor, "phone_mirror_host_poll", { p_session: b.session })).status, "paired");
  await silent("device_seen_at", 151, b.session);
  assert.equal((await db.rpc(doctor, "phone_mirror_host_poll", { p_session: b.session })).reason, "phone_lost");
  // Um QR Code numa página que sumiu não pode ficar valendo.
  const left = await fresh();
  await silent("host_seen_at", 31, left.session);
  assert.equal((await db.rpc(ANON, "phone_mirror_claim", { p_code: left.code })).error, "qr_invalid");
  const c = await fresh();
  await db.rpc(ANON, "phone_mirror_claim", { p_code: c.code });
  await db.pool.query("UPDATE public.phone_mirror_sessions SET expires_at = now() WHERE id = $1", [c.session]);
  assert.equal((await db.rpc(doctor, "phone_mirror_host_poll", { p_session: c.session })).reason, "time_limit");
});

test("tabelas e funções internas não são acessíveis direto pela API", async () => {
  const client = await db.pool.connect();
  try {
    for (const role of ["anon", "authenticated"]) {
      for (const sql of ["SELECT * FROM public.phone_mirror_sessions", "SELECT * FROM public.phone_mirror_signals", "INSERT INTO public.phone_mirror_signals (session_id, sender, kind, payload) VALUES (gen_random_uuid(), 'host', 'answer', '{}')"]) {
        await client.query(`SET ROLE ${role}`);
        await assert.rejects(client.query(sql), /permission denied/);
        await client.query("RESET ROLE");
      }
      const { rows } = await client.query(
        "SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname LIKE '%phone\\_mirror%' AND has_function_privilege($1, p.oid, 'EXECUTE') ORDER BY 1", [role]);
      const device = ["phone_mirror_claim", "phone_mirror_device_assist", "phone_mirror_device_brisa", "phone_mirror_device_end", "phone_mirror_device_poll", "phone_mirror_device_send"];
      const host = ["phone_mirror_create", "phone_mirror_host_assist", "phone_mirror_host_end", "phone_mirror_host_night", "phone_mirror_host_poll", "phone_mirror_host_send"];
      assert.deepEqual(rows.map(r => r.proname), (role === "anon" ? device : [...device, ...host]).sort());
    }
  } finally { client.release(); }
});

test("a migração pode ser reaplicada sem perder sessões", async () => {
  const s = await fresh();
  await db.pool.query(MIGRATION);
  assert.equal((await db.rpc(doctor, "phone_mirror_host_poll", { p_session: s.session })).status, "waiting");
});
