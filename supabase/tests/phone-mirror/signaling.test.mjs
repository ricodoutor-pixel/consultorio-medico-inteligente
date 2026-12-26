// Sinalização, encerramento e TURN temporário.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { openTestDatabase } from "./db.mjs";

let db;
before(async () => { db = await openTestDatabase(); });
after(async () => { await db.close(); });
const SDP = "v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\n";

async function paired() {
  const who = await db.person({ doctor: true });
  const s = await db.rpc(who, "phone_mirror_create");
  const phone = await db.rpc(null, "phone_mirror_claim", { p_code: s.code });
  const key = { p_session: phone.session, p_secret: phone.secret };
  return {
    who, id: s.session, phone,
    host: (fn, args = {}) => db.rpc(who, `phone_mirror_host_${fn}`, { p_session: s.session, ...args }),
    device: (fn, args = {}) => db.rpc(null, `phone_mirror_device_${fn}`, { ...key, ...args }),
  };
}

test("oferta, resposta e candidatos chegam só ao outro lado, uma vez cada", async () => {
  const p = await paired();
  const offer = await p.device("send", { p_kind: "offer", p_payload: { sdp: SDP, extra: "descartar" } });
  let seen = await p.host("poll", { p_after: 0 });
  assert.equal(seen.signals.length, 1);
  assert.deepEqual(seen.signals[0], { id: offer.id, kind: "offer", payload: { sdp: SDP } });
  assert.equal(seen.ice[0].urls[0], "stun:stun.l.google.com:19302");
  assert.deepEqual((await p.host("poll", { p_after: offer.id })).signals, []);
  assert.deepEqual((await p.device("poll", { p_after: 0 })).signals, []);
  await p.host("send", { p_kind: "answer", p_payload: { sdp: SDP, offer: offer.id } });
  await p.host("send", { p_kind: "ice", p_payload: { candidates: [{ candidate: "candidate:1 1 udp 1 192.0.2.1 9 typ host", sdpMid: "0", sdpMLineIndex: 0, usernameFragment: "x" }] } });
  seen = await p.device("poll", { p_after: 0 });
  assert.deepEqual(seen.signals.map(s => s.kind), ["answer", "ice"]);
  assert.equal(seen.signals[0].payload.offer, offer.id);
  assert.deepEqual(Object.keys(seen.signals[1].payload.candidates[0]).sort(), ["candidate", "sdpMLineIndex", "sdpMid"]);
});

test("mensagem fora do papel, malformada ou grande demais é recusada", async () => {
  const p = await paired();
  const bad = [
    ["device", "answer", { sdp: SDP, offer: 1 }], ["host", "offer", { sdp: SDP }], ["device", "command", { tap: [1, 2] }],
    ["device", "offer", { sdp: "<script>" }], ["device", "offer", { sdp: 5 }], ["device", "offer", { sdp: "v=0" + "a".repeat(70000) }], ["device", "offer", [SDP]],
    ["host", "answer", { sdp: SDP }], ["host", "answer", { sdp: SDP, offer: "1; drop table" }],
    ["device", "ice", { candidates: [] }], ["device", "ice", { candidates: "x" }], ["device", "ice", { candidates: [{ candidate: "a".repeat(1001) }] }],
    ["device", "ice", { candidates: Array(21).fill({ candidate: "c" }) }], ["device", "ice", { candidates: ["c"] }], ["device", "ice", { candidates: [{ candidate: "c", sdpMLineIndex: "abc" }] }],
  ];
  for (const [side, p_kind, p_payload] of bad) {
    assert.equal((await p[side]("send", { p_kind, p_payload })).error, "invalid_signal", `${side} ${p_kind} ${JSON.stringify(p_payload).slice(0, 60)}`);
  }
  assert.deepEqual((await p.host("poll")).signals, []);
});

test("quantidade de mensagens por lado é limitada", async () => {
  const p = await paired();
  await db.pool.query("INSERT INTO public.phone_mirror_signals (session_id, sender, kind, payload) SELECT $1, 'device', 'ice', '{}' FROM generate_series(1, 200)", [p.id]);
  assert.equal((await p.device("send", { p_kind: "offer", p_payload: { sdp: SDP } })).error, "too_many_signals");
});

test("encerrar pelo computador para o celular, apaga a sinalização e recusa o que vier depois", async () => {
  const p = await paired();
  await p.device("send", { p_kind: "offer", p_payload: { sdp: SDP } });
  assert.equal((await p.host("end")).status, "ended");
  assert.deepEqual(await p.device("poll"), { status: "ended", reason: "computer_stopped" });
  assert.equal((await p.device("send", { p_kind: "offer", p_payload: { sdp: SDP } })).error, "not_paired");
  assert.equal((await p.host("send", { p_kind: "answer", p_payload: { sdp: SDP, offer: 1 } })).error, "not_paired");
  const { rows } = await db.pool.query("SELECT count(*)::int n FROM public.phone_mirror_signals WHERE session_id = $1", [p.id]);
  assert.equal(rows[0].n, 0);
});

test("encerrar pelo celular informa o motivo; o primeiro motivo prevalece", async () => {
  const p = await paired();
  await p.device("end", { p_reason: "capture_revoked" });
  assert.deepEqual(await p.host("poll"), { status: "ended", reason: "capture_revoked" });
  await p.host("end");
  assert.equal((await p.host("poll")).reason, "capture_revoked");
  // O adeus do celular pode chegar antes pelo canal direto: o computador registra quem de fato encerrou.
  for (const reason of ["phone_stopped", "capture_revoked", "phone_error"]) {
    const direct = await paired();
    await direct.host("end", { p_reason: reason });
    assert.deepEqual(await direct.device("poll"), { status: "ended", reason });
  }
  const q = await paired();
  await q.device("end", { p_reason: "texto livre <b>" });
  assert.equal((await q.host("poll")).reason, "phone_stopped");
});

test("TURN: credencial temporária e conferível, sem expor o segredo", async () => {
  const p0 = await paired();
  assert.equal(p0.phone.ice.length, 1, "sem segredo configurado só há STUN");
  await db.pool.query("INSERT INTO vault.secrets_plain VALUES ('MIRROR_TURN_SECRET', 'segredo-de-teste'), ('MIRROR_TURN_URLS', 'turn:turn.exemplo.test:3478?transport=udp, turn:turn.exemplo.test:3478?transport=tcp')");
  try {
    const p = await paired();
    const turn = p.phone.ice[1];
    assert.deepEqual(turn.urls, ["turn:turn.exemplo.test:3478?transport=udp", "turn:turn.exemplo.test:3478?transport=tcp"]);
    assert.equal(turn.credential, createHmac("sha1", "segredo-de-teste").update(turn.username).digest("base64"));
    const validFor = Number(turn.username.split(":")[0]) - Date.now() / 1000;
    assert.ok(validFor > 3500 && validFor <= 3601, `validade ${validFor}`);
    assert.ok(!JSON.stringify(p.phone).includes("segredo-de-teste"));
    await p.device("send", { p_kind: "offer", p_payload: { sdp: SDP } });
    const host = await p.host("poll");
    assert.equal(host.ice.length, 2);
    assert.notEqual(host.ice[1].username, turn.username);
  } finally { await db.pool.query("DELETE FROM vault.secrets_plain"); }
});
