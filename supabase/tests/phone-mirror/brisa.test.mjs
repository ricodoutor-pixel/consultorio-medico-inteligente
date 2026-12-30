// Enfª Brisa no celular: quem pode usar, autorização dada no aparelho, saldo pré-pago, cobrança única e recarga.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { openTestDatabase, SERVICE } from "./db.mjs";

let db;
before(async () => { db = await openTestDatabase(); });
after(async () => { await db.close(); });
const open = access => db.pool.query("UPDATE public.brisa_credit_settings SET access = $1, dollar = 5, dollar_on = current_date - 5, margin = 0.10, tax = 0, pix_fee = 0.0099", [access]);
beforeEach(() => open("all"));

const REAL = 1_000_000;
const give = (who, cents) => db.rpc(SERVICE, "brisa_credit_adjust", { p_user: who.sub, p_cents: cents, p_note: "teste" });
const begin = (who, session, cost = 0.01) => db.rpc(who, "brisa_step_begin", { p_session: session, p_least_cost: cost });
const end = (step, cost, details = {}) => db.rpc(SERVICE, "brisa_step_end", { p_step: step, p_cost: cost, p_details: details });
const wallet = who => db.rpc(who, "brisa_wallet");

/** Médico com celular pareado; a Brisa já autorizada nele, se `granted`. */
async function mirrored({ granted = true, ...profile } = { doctor: true }) {
  const who = await db.person({ doctor: true, ...profile });
  const { code, session } = await db.rpc(who, "phone_mirror_create");
  const phone = await db.rpc(null, "phone_mirror_claim", { p_code: code });
  const allow = value => db.rpc(null, "phone_mirror_device_brisa", { p_session: session, p_secret: phone.secret, p_granted: value });
  if (granted) await allow(true);
  return { who, session, phone, allow };
}

test("nasce desligada: o celular nem oferece, e nada é aceito", async () => {
  const { rows } = await db.pool.query("SELECT column_default FROM information_schema.columns WHERE table_name = 'brisa_credit_settings' AND column_name = 'access'");
  assert.match(rows[0].column_default, /'off'/);
  await open("off");
  const { who, session, phone, allow } = await mirrored({ granted: false });
  assert.equal(phone.brisa_available, false);
  assert.deepEqual(await allow(true), { error: "brisa_off" });
  assert.equal((await db.rpc(who, "phone_mirror_host_poll", { p_session: session })).brisa_available, false);
  assert.equal((await wallet(who)).open, false);
  assert.deepEqual(await begin(who, session), { error: "brisa_off" });
  assert.deepEqual(await db.rpc(who, "brisa_topup_open", { p_cents: 2000 }), { error: "brisa_off" });
});

test("o alarme de saúde nasce desligado; ligado, vale no passo seguinte", async () => {
  const { who, session } = await mirrored();
  await give(who, 1000);
  for (const on of [false, true]) {
    if (on) await db.pool.query("UPDATE public.brisa_credit_settings SET health_alarm = true");
    const { step, health_alarm } = await begin(who, session);
    await end(step, 0);
    assert.deepEqual([health_alarm, (await wallet(who)).health_alarm], [on, on]);
  }
});

test("em teste, só o administrador vê", async () => {
  await open("admins");
  assert.equal((await mirrored({ granted: false })).phone.brisa_available, false);
  assert.equal((await mirrored({ granted: false, doctor: false, admin: true })).phone.brisa_available, true);
});

test("só o celular autoriza; retirar ou encerrar vale na hora", async () => {
  const { who, session, phone, allow } = await mirrored({ granted: false });
  await give(who, 1000);
  assert.deepEqual(await begin(who, session), { error: "brisa_not_authorized" });
  assert.deepEqual(await db.rpc(null, "phone_mirror_device_brisa", { p_session: session, p_secret: "0".repeat(64), p_granted: true }), { error: "not_found" });
  assert.deepEqual(await allow(true), { brisa: true });
  assert.equal((await db.rpc(who, "phone_mirror_host_poll", { p_session: session })).brisa, true);
  const first = await begin(who, session);
  assert.ok(first.step);
  await end(first.step, 0);
  assert.deepEqual(await allow(false), { brisa: false });
  assert.deepEqual(await begin(who, session), { error: "brisa_not_authorized" });
  await allow(true);
  await db.rpc(null, "phone_mirror_device_end", { p_session: session, p_secret: phone.secret });
  assert.deepEqual(await begin(who, session), { error: "not_paired" });
  const { rows } = await db.pool.query("SELECT brisa_consent_at FROM public.phone_mirror_sessions WHERE id = $1", [session]);
  assert.equal(rows[0].brisa_consent_at, null);
});

test("autorizar o Claude não autoriza a Brisa, nem o contrário", async () => {
  await db.pool.query("INSERT INTO vault.secrets_plain VALUES ('MIRROR_ASSIST_URL', 'https://ponte.test') ON CONFLICT DO NOTHING");
  const { who, session, phone } = await mirrored();
  let seen = await db.rpc(who, "phone_mirror_host_poll", { p_session: session });
  assert.deepEqual([seen.brisa, seen.assist], [true, false]);
  await db.rpc(null, "phone_mirror_device_brisa", { p_session: session, p_secret: phone.secret, p_granted: false });
  await db.rpc(null, "phone_mirror_device_assist", { p_session: session, p_secret: phone.secret, p_granted: true });
  seen = await db.rpc(who, "phone_mirror_host_poll", { p_session: session });
  assert.deepEqual([seen.brisa, seen.assist], [false, true]);
  await db.pool.query("DELETE FROM vault.secrets_plain");
});

test("modo noite: até 10 horas, só com a Brisa autorizada no celular; desligado, volta aos 60 minutos", async () => {
  const { who, session, allow } = await mirrored({ granted: false });
  const night = (on, as = who) => db.rpc(as, "phone_mirror_host_night", { p_session: session, p_on: on });
  const HOUR = 3600;
  const about = (reply, seconds) => assert.ok(Math.abs(reply.expires_in - seconds) <= 5, JSON.stringify(reply));
  assert.deepEqual(await night(true), { error: "brisa_not_authorized" });
  about(await night(false), HOUR);
  await allow(true);
  about(await night(true), 10 * HOUR);
  about(await night(true), 10 * HOUR);
  about(await db.rpc(who, "phone_mirror_host_poll", { p_session: session }), 10 * HOUR);
  // As dez horas contam do pareamento: ligar de novo no meio da noite não soma mais dez.
  await db.pool.query("UPDATE public.phone_mirror_sessions SET paired_at = paired_at - interval '9 hours' WHERE id = $1", [session]);
  about(await night(true), HOUR);
  await db.pool.query("UPDATE public.phone_mirror_sessions SET paired_at = now() WHERE id = $1", [session]);
  about(await night(true), 10 * HOUR);
  about(await night(false), HOUR);

  assert.deepEqual(await night(true, await db.person({ doctor: true })), { error: "not_found" });
  await assert.rejects(night(true, null), /permission denied/);
  await db.pool.query("UPDATE public.phone_mirror_sessions SET paired_at = now() - interval '11 hours' WHERE id = $1", [session]);
  await night(true);
  assert.deepEqual(await night(true), { error: "not_paired" }, "passou das dez horas: a transmissão terminou");
});

test("ninguém usa a transmissão de outra pessoa", async () => {
  const { session } = await mirrored();
  const other = await db.person({ doctor: true });
  await give(other, 1000);
  assert.deepEqual(await begin(other, session), { error: "not_found" });
  await assert.rejects(begin(null, session), /permission denied/);
});

test("o preço é o custo com 10% de ganho, já descontada a tarifa do Pix", async () => {
  const { who, session } = await mirrored();
  await give(who, 1000);
  const { step, budget } = await begin(who, session);
  const rate = 5 * 1.1 / (1 - 0.0099);
  assert.ok(Math.abs(budget - 10 / rate) < 1e-5);
  const { charged, balance } = await end(step, 0.02, { model: "carbon", in: 4000, out: 200 });
  assert.equal(charged, Math.ceil(0.02 * rate * REAL));
  assert.equal(balance, 10 * REAL - charged);
  // O que sobra da recarga, sem a tarifa: custo mais 10%.
  assert.ok(Math.abs(charged / REAL * (1 - 0.0099) - 0.02 * 5 * 1.1) < 1e-5);
  const { rows } = await db.pool.query("SELECT kind, amount, balance, details FROM public.brisa_credit_entries WHERE ref = $1", [`uso:${step}`]);
  assert.deepEqual(rows[0], { kind: "uso", amount: String(-charged), balance: String(balance), details: { model: "carbon", in: 4000, out: 200, cost_usd: 0.02, dollar: 5 } });
});

test("sem saldo para o mínimo do passo, nada começa", async () => {
  const { who, session } = await mirrored();
  assert.deepEqual(await begin(who, session, 0), { error: "no_credit", balance: 0 });
  await give(who, 5);
  assert.deepEqual(await begin(who, session, 0.01), { error: "no_credit", balance: 50_000 });
  assert.ok((await begin(who, session, 0.005)).step);
  assert.equal((await begin(who, session, -1)).error, "invalid_request");
});

test("dez passos ao mesmo tempo: só um entra, e a conta se solta sozinha", async () => {
  const { who, session } = await mirrored();
  await give(who, 1000);
  const tries = await Promise.all(Array.from({ length: 10 }, () => begin(who, session)));
  assert.equal(tries.filter(t => t.step).length, 1);
  assert.equal(tries.filter(t => t.error === "step_running").length, 9);
  await db.pool.query("UPDATE public.brisa_credit_accounts SET step_until = now() - interval '1 second' WHERE user_id = $1", [who.sub]);
  assert.ok((await begin(who, session)).step);
});

test("um passo é cobrado uma vez, nunca além do saldo; se a IA falhou, de graça", async () => {
  const { who, session } = await mirrored();
  await give(who, 10);
  const free = await begin(who, session);
  assert.deepEqual(await end(free.step, 0), { charged: 0, balance: 100_000 });
  const { step } = await begin(who, session);
  const twice = await Promise.all([end(step, 0.01), end(step, 0.01)]);
  assert.equal(twice.filter(r => r.charged > 0).length, 1);
  assert.equal(twice.filter(r => r.error === "not_found").length, 1);
  const last = await begin(who, session, 0);
  assert.deepEqual(await end(last.step, 50), { charged: 100_000 - twice.find(r => r.charged).charged, balance: 0 });
  assert.equal((await wallet(who)).balance, 0);
});

test("o Pix credita uma vez, só com o valor e o pagamento certos", async () => {
  const who = await db.person({ doctor: true, email: "medica@exemplo.test" });
  for (const cents of [999, 100001, null]) assert.deepEqual(await db.rpc(who, "brisa_topup_open", { p_cents: cents }), { error: "invalid_amount" });
  const { topup, email } = await db.rpc(who, "brisa_topup_open", { p_cents: 2000 });
  assert.equal(email, "medica@exemplo.test");
  await db.rpc(SERVICE, "brisa_topup_attach", { p_topup: topup, p_payment: "111" });
  assert.equal(await db.rpc(SERVICE, "brisa_topup_known", { p_payment: "111" }), true);
  assert.equal(await db.rpc(SERVICE, "brisa_topup_known", { p_payment: "222" }), false);
  assert.deepEqual((await wallet(who)).pending, { topup, payment: "111", cents: 2000 });
  const pay = (payment, cents, id = topup) => db.rpc(SERVICE, "brisa_topup_pay", { p_topup: id, p_payment: payment, p_cents: cents });
  assert.equal((await pay("111", 1999)).error, "topup_mismatch");
  assert.equal((await pay("222", 2000)).error, "topup_mismatch");
  const paid = await Promise.all(Array.from({ length: 5 }, () => pay("111", 2000)));
  assert.ok(paid.every(r => r.paid && r.balance === 20 * REAL));
  const after = await wallet(who);
  assert.deepEqual([after.balance, after.pending], [20 * REAL, null]);
  assert.deepEqual(after.statement.map(({ kind, amount, count }) => ({ kind, amount, count })), [{ kind: "recarga", amount: 20 * REAL, count: 1 }]);
});

test("Pix devolvido sai do saldo uma vez, até onde houver", async () => {
  const { who, session } = await mirrored();
  const { topup } = await db.rpc(who, "brisa_topup_open", { p_cents: 1000 });
  assert.equal((await db.rpc(SERVICE, "brisa_topup_refund", { p_payment: "333" })).error, "topup_mismatch");
  await db.rpc(SERVICE, "brisa_topup_pay", { p_topup: topup, p_payment: "333", p_cents: 1000 });
  const { charged } = await end((await begin(who, session)).step, 0.5);
  assert.ok(charged > 2 * REAL);
  for (let i = 0; i < 2; i++) assert.deepEqual(await db.rpc(SERVICE, "brisa_topup_refund", { p_payment: "333" }), { refunded: true, balance: 0 });
  const { rows } = await db.pool.query("SELECT amount FROM public.brisa_credit_entries WHERE ref = 'estorno:333'");
  assert.equal(Number(rows[0].amount), charged - 10 * REAL);
});

test("no máximo dez Pix por hora", async () => {
  const who = await db.person({ doctor: true });
  const made = await Promise.all(Array.from({ length: 12 }, () => db.rpc(who, "brisa_topup_open", { p_cents: 1000 })));
  assert.equal(made.filter(m => m.topup).length, 10);
  assert.equal(made.filter(m => m.error === "too_many_topups").length, 2);
});

test("a cotação só anda para a frente, sem saltos", async () => {
  const day = async n => (await db.pool.query("SELECT (current_date + $1::int)::text d", [n])).rows[0].d;
  const set = async (dollar, n) => { await db.rpc(SERVICE, "brisa_set_dollar", { p_dollar: dollar, p_on: n === null ? null : await day(n) }); };
  const who = await db.person({ doctor: true });
  assert.equal((await wallet(who)).dollar, 5);
  await set(5.2, -1);
  assert.deepEqual([(await wallet(who)).dollar, (await wallet(who)).dollar_old], [5.2, false]);
  for (const [dollar, on] of [[5.3, -2], [9, 0], [1, 0], [5.3, 1], [null, null]]) await set(dollar, on);
  assert.equal((await wallet(who)).dollar, 5.2);
});

test("dinheiro e cotação só pelo servidor; tabelas fechadas para todos", async () => {
  const who = await db.person({ doctor: true, admin: true });
  const id = "00000000-0000-0000-0000-000000000000";
  for (const person of [who, null]) {
    for (const [fn, args] of [
      ["brisa_step_end", { p_step: id, p_cost: 0 }], ["brisa_topup_attach", { p_topup: id, p_payment: "1" }], ["brisa_topup_known", { p_payment: "1" }],
      ["brisa_topup_pay", { p_topup: id, p_payment: "1", p_cents: 1000 }], ["brisa_topup_refund", { p_payment: "1" }],
      ["brisa_set_dollar", { p_dollar: 5, p_on: "2026-12-28" }], ["brisa_credit_adjust", { p_user: who.sub, p_cents: 1000, p_note: "" }],
      ["_brisa_move", { p_user: who.sub, p_kind: "ajuste", p_ref: "x", p_amount: 1, p_details: {} }], ["_brisa_rate", {}], ["_brisa_open_for", { p_user: who.sub }],
    ]) await assert.rejects(db.rpc(person, fn, args), /permission denied/, fn);
  }
  await assert.rejects(wallet(null), /permission denied/);
  for (const table of ["settings", "accounts", "entries", "topups"]) {
    for (const role of ["anon", "authenticated"]) {
      const { rows } = await db.pool.query("SELECT has_table_privilege($1, $2, 'SELECT') OR has_table_privilege($1, $2, 'UPDATE') OR has_table_privilege($1, $2, 'INSERT') OR has_table_privilege($1, $2, 'DELETE') AS any", [role, `public.brisa_credit_${table}`]);
      assert.equal(rows[0].any, false, `${role} ${table}`);
    }
  }
});

test("excluir a conta apaga o saldo e deixa o extrato sem dono", async () => {
  const who = await db.person({ doctor: true });
  await give(who, 1000);
  await db.pool.query("DELETE FROM auth.users WHERE id = $1", [who.sub]);
  assert.equal((await db.pool.query("SELECT 1 FROM public.brisa_credit_accounts WHERE user_id = $1", [who.sub])).rowCount, 0);
  const { rows } = await db.pool.query("SELECT user_id FROM public.brisa_credit_entries ORDER BY id DESC LIMIT 1");
  assert.equal(rows[0].user_id, null);
});
