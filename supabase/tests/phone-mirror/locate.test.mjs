// Localização do celular: quem liga, quem vê, por quanto tempo fica e o que acontece com dados errados.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { openTestDatabase } from "./db.mjs";

let db;
const ANON = null;
before(async () => { db = await openTestDatabase(); });
after(async () => { await db.close(); });

/** Uma conta com um celular espelhado, como depois de ler o QR Code. */
async function mirrored(who) {
  who ||= await db.person({ doctor: true, email: "medica@exemplo.test" });
  const { code } = await db.rpc(who, "phone_mirror_create");
  const { session, secret } = await db.rpc(ANON, "phone_mirror_claim", { p_code: code });
  return { who, session, link: (name, key) => db.rpc(ANON, "phone_locate_link", { p_session: session, p_secret: secret, p_name: name, ...(key && { p_key: key }) }) };
}
async function located(name = "Celular da Ana") {
  const { who, link } = await mirrored();
  const { key } = await link(name);
  return { who, key, report: body => db.rpc(ANON, "phone_locate_report", { p_key: key, p_report: { now: Date.now(), ...body } }), phone: async () => (await db.rpc(who, "phone_locate_view")).phones[0] };
}
const point = (minutesAgo, lat, lon, accuracy = 12) => ({ at: Date.now() - minutesAgo * 60_000, lat, lon, accuracy });
const today = () => new Date().toISOString().slice(0, 10);

test("liga só com a tela espelhada, e a chave não fica gravada", async () => {
  const phone = await mirrored();
  const { key } = await phone.link("  POCO C75\n ");
  assert.match(key, /^[a-f0-9]{64}$/);
  const { rows } = await db.pool.query("SELECT t::text AS text, name FROM public.phone_trackers t");
  assert.ok(!rows[0].text.includes(key));
  assert.equal(rows[0].name, "POCO C75");
  await db.rpc(phone.who, "phone_mirror_host_end", { p_session: phone.session });
  assert.deepEqual(await phone.link("Outro"), { error: "not_paired" });
  assert.deepEqual(await db.rpc(ANON, "phone_locate_link", { p_session: phone.session, p_secret: "0".repeat(64), p_name: "x" }), { error: "not_found" });
});

test("o dono vê posição, trajeto, bateria, passos e andares; mais ninguém vê", async () => {
  const { who, report, phone } = await located();
  assert.deepEqual(await phone().then(({ last, route, days, battery, off }) => ({ last, route, days, battery, off })), { last: null, route: [], days: [], battery: null, off: false });
  const reply = await report({ points: [point(10, -23.55, -46.63), point(5, -23.56, -46.64), point(0, -23.57, -46.65, 8.4)], battery: 73, days: { [today()]: { steps: 1200, floors: 4 } } });
  assert.deepEqual(reply, { watched: true, ring: false });
  const seen = await phone();
  assert.equal(seen.name, "Celular da Ana");
  assert.ok(seen.seen <= 2);
  assert.deepEqual(seen.last.slice(1), [-23.57, -46.65, 8]);
  assert.deepEqual(seen.route.map(([, lat, lon]) => [lat, lon]), [[-23.55, -46.63], [-23.56, -46.64], [-23.57, -46.65]]);
  assert.ok(Math.abs(seen.route[0][0] - 600) <= 2, "os pontos vêm com a idade em segundos");
  assert.equal(seen.battery, 73);
  assert.deepEqual(seen.days, [{ day: today(), steps: 1200, floors: 4 }]);

  for (const other of [await db.person({ doctor: true }), await db.person({ admin: true })]) {
    assert.deepEqual(await db.rpc(other, "phone_locate_view"), { phones: [] });
    assert.deepEqual(await db.rpc(other, "phone_locate_ring", { p_tracker: seen.id }), { error: "not_found" });
    assert.deepEqual(await db.rpc(other, "phone_locate_forget", { p_tracker: seen.id, p_phone: true }), { error: "not_found" });
  }
  await db.pool.query("DELETE FROM auth.sessions WHERE id = $1", [who.login]);
  assert.deepEqual(await db.rpc(who, "phone_locate_view"), { error: "sign_in_required" }, "sair da conta fecha o mapa");
});

test("sem acesso direto às tabelas nem às funções do dono", async () => {
  await assert.rejects(db.rpc(ANON, "phone_locate_view"), /permission denied/);
  const { rows } = await db.pool.query(`SELECT p.proname, has_function_privilege('anon', p.oid, 'EXECUTE') AS anon, has_function_privilege('authenticated', p.oid, 'EXECUTE') AS signed
    FROM pg_proc p WHERE p.proname LIKE '%phone\\_locate%' ORDER BY 1`);
  assert.deepEqual(rows.map(r => [r.proname, r.anon, r.signed]), [
    ["_phone_locate_expire", false, false], ["_phone_locate_owner", false, false], ["phone_locate_forget", false, true], ["phone_locate_link", true, true],
    ["phone_locate_report", true, true], ["phone_locate_ring", false, true], ["phone_locate_view", false, true],
  ]);
  for (const table of ["phone_trackers", "phone_tracker_points", "phone_tracker_days"]) {
    for (const role of ["anon", "authenticated"]) {
      const { rows: [can] } = await db.pool.query("SELECT has_table_privilege($1, $2, 'SELECT, INSERT, UPDATE, DELETE') AS any", [role, `public.${table}`]);
      assert.equal(can.any, false, `${role} em ${table}`);
    }
    const { rows: [t] } = await db.pool.query("SELECT relrowsecurity FROM pg_class WHERE oid = $1::regclass", [`public.${table}`]);
    assert.equal(t.relrowsecurity, true);
  }
});

test("ligar de novo no mesmo celular mantém o trajeto e troca a chave; em outra conta, a antiga deixa de receber", async () => {
  const phone = await mirrored();
  const first = (await phone.link("Um")).key;
  await db.rpc(ANON, "phone_locate_report", { p_key: first, p_report: { now: Date.now(), points: [point(1, 1, 1)] } });
  const { key: second, same } = await phone.link("Dois", first);
  assert.notEqual(second, first);
  assert.equal(same, true);
  assert.deepEqual(await db.rpc(ANON, "phone_locate_report", { p_key: first, p_report: { now: Date.now() } }), { error: "removed" });
  const { phones } = await db.rpc(phone.who, "phone_locate_view");
  assert.deepEqual(phones.map(p => [p.name, p.route.length]), [["Dois", 1]]);

  const other = await mirrored(await db.person({ doctor: true }));
  assert.equal((await other.link("Dois", second)).same, false);
  assert.equal((await db.rpc(phone.who, "phone_locate_view")).phones[0].off, true);
  assert.deepEqual((await db.rpc(other.who, "phone_locate_view")).phones.map(p => p.route), [[]], "o trajeto de uma conta não passa para a outra");
});

test("no máximo cinco celulares por conta, mesmo pedindo ao mesmo tempo", async () => {
  const phone = await mirrored();
  const all = await Promise.all(Array.from({ length: 8 }, (_, i) => phone.link(`n${i}`)));
  assert.equal(all.filter(r => r.key).length, 5);
  assert.equal(all.filter(r => r.error === "too_many").length, 3);
});

test("desligar no celular avisa o dono e não apaga o trajeto; religar volta", async () => {
  const { report, phone } = await located();
  await report({ points: [point(2, 10, 20)] });
  await report({ off: true });
  assert.deepEqual(await phone().then(({ off, route }) => [off, route.length]), [true, 1]);
  await report({});
  assert.equal((await phone()).off, false);
});

test("tocar: o pedido chega uma vez, e pedido velho não toca", async () => {
  const { who, report, phone } = await located();
  const { id } = await phone();
  assert.deepEqual(await db.rpc(who, "phone_locate_ring", { p_tracker: id }), {});
  assert.equal((await phone()).ringing, true);
  assert.equal((await report({})).ring, true);
  assert.equal((await report({})).ring, false);
  assert.equal((await phone()).ringing, false);
  await db.rpc(who, "phone_locate_ring", { p_tracker: id });
  await db.pool.query("UPDATE public.phone_trackers SET ring_at = now() - interval '16 minutes' WHERE id = $1", [id]);
  assert.equal((await report({})).ring, false);
  await report({ off: true });
  assert.deepEqual(await db.rpc(who, "phone_locate_ring", { p_tracker: id }), { error: "not_found" }, "desligado não toca");
});

test("o celular sabe se alguém está com o mapa aberto", async () => {
  const { who, report } = await located();
  assert.equal((await report({})).watched, false);
  await db.rpc(who, "phone_locate_view");
  assert.equal((await report({})).watched, true);
  await db.pool.query("UPDATE public.phone_trackers SET watched_at = now() - interval '61 seconds'");
  assert.equal((await report({})).watched, false);
});

test("apagar o trajeto deixa o celular; tirar o celular apaga tudo e ele fica sabendo", async () => {
  const { who, report, phone } = await located();
  await report({ points: [point(1, 1, 1)], days: { [today()]: { steps: 5 } } });
  const { id } = await phone();
  assert.deepEqual(await db.rpc(who, "phone_locate_forget", { p_tracker: id, p_phone: false }), {});
  assert.deepEqual(await phone().then(({ last, route, days }) => ({ last, route, days })), { last: null, route: [], days: [{ day: today(), steps: 5, floors: null }] });
  await report({ points: [point(0, 2, 2)] });
  assert.deepEqual(await db.rpc(who, "phone_locate_forget", { p_tracker: id, p_phone: true }), {});
  assert.deepEqual(await db.rpc(who, "phone_locate_view"), { phones: [] });
  assert.deepEqual(await report({}), { error: "removed" });
  const { rows } = await db.pool.query("SELECT (SELECT count(*) FROM public.phone_tracker_points WHERE tracker_id = $1)::int AS points, (SELECT count(*) FROM public.phone_tracker_days WHERE tracker_id = $1)::int AS days", [id]);
  assert.deepEqual(rows[0], { points: 0, days: 0 });
});

test("mandar de novo não duplica; o número de passos só cresce no dia", async () => {
  const { report, phone } = await located();
  const points = [point(3, 1, 1), point(2, 2, 2)];
  await report({ points, days: { [today()]: { steps: 900, floors: 2 } } });
  await report({ points, days: { [today()]: { steps: 40, floors: 0 } } });
  const { route, days } = await phone();
  assert.equal(route.length, 2);
  assert.deepEqual(days, [{ day: today(), steps: 900, floors: 2 }]);
});

test("ponto impossível, do futuro ou velho não entra; relógio errado é corrigido", async () => {
  const { report, phone } = await located();
  await report({ points: [point(1, 91, 0), point(1, 0, 181), point(1, 0, 0, -1), point(-10, 5, 5), point(8 * 24 * 60, 6, 6), point(1, 7, 7)] });
  assert.deepEqual((await phone()).route.map(p => p.slice(1)), [[7, 7]]);

  const wrong = await located();
  const hour = 3_600_000;
  await wrong.report({ now: Date.now() + 5 * hour, points: [{ ...point(4, 8, 8), at: Date.now() + 5 * hour - 240_000 }] });
  const [[age]] = (await wrong.phone()).route;
  assert.ok(Math.abs(age - 240) <= 2, `idade ${age}`);
});

test("posição com erro de quarteirões serve de última notícia, mas não entra no trajeto", async () => {
  const { report, phone } = await located();
  await report({ points: [point(5, 1, 1), point(1, 2, 2, 1500)] });
  const { last, route } = await phone();
  assert.deepEqual(last.slice(1), [2, 2, 1500]);
  assert.deepEqual(route.map(p => p.slice(1)), [[1, 1]]);
});

test("trajeto grande chega resumido, com o começo do dia e a última posição", async () => {
  const { report, phone } = await located();
  for (let part = 0; part < 4; part++) await report({ points: Array.from({ length: 500 }, (_, i) => point((part * 500 + i) * 0.7, part, i / 10)) });
  const { route } = await phone();
  assert.ok(route.length > 300 && route.length <= 500, `${route.length} pontos`);
  assert.deepEqual(route.at(-1).slice(1), [0, 0]);
  assert.ok(route[0][0] > 23 * 3600);
});

test("dado malformado é recusado sem gravar nem travar o celular", async () => {
  const { report, phone } = await located();
  for (const body of [{ points: [{ at: "ontem", lat: 1, lon: 1, accuracy: 1 }] }, { days: { ontem: { steps: 1 } } }, { battery: "cheia" }, { points: { a: 1 } }]) {
    assert.deepEqual(await report(body), { error: "invalid" }, JSON.stringify(body));
  }
  for (const value of [null, "texto", []]) assert.deepEqual(await db.rpc(ANON, "phone_locate_report", { p_key: "a".repeat(64), p_report: JSON.stringify(value) }), { error: "invalid" });
  assert.deepEqual(await db.rpc(ANON, "phone_locate_report", { p_key: "curta", p_report: {} }), { error: "removed" });
  assert.deepEqual(await report({ days: { [today()]: { steps: -1 }, "2020-01-01": { steps: 10 } }, battery: 300 }), { watched: false, ring: false });
  const { last, days, battery } = await phone();
  assert.deepEqual({ last, days, battery }, { last: null, days: [], battery: null });
});

test("a limpeza apaga o trajeto de 7 dias e o celular de 90", async () => {
  const { who, report, phone } = await located();
  await report({ points: [point(60, 1, 1)], days: { [today()]: { steps: 5 } } });
  await db.pool.query("SELECT public._phone_locate_expire()");
  assert.equal((await phone()).route.length, 1);
  await db.pool.query("UPDATE public.phone_tracker_points SET at = at - interval '8 days'");
  await db.pool.query("UPDATE public.phone_tracker_days SET day = current_date - 8");
  await db.pool.query("SELECT public._phone_locate_expire()");
  assert.deepEqual(await phone().then(({ last, days }) => ({ last, days })), { last: null, days: [] });
  await db.pool.query("UPDATE public.phone_trackers SET seen_at = now() - interval '91 days'");
  await db.pool.query("SELECT public._phone_locate_expire()");
  assert.deepEqual(await db.rpc(who, "phone_locate_view"), { phones: [] });
});
