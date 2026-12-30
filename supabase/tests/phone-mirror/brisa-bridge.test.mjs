// A função ai-gateway de verdade (no Deno), com as funções SQL reais e Gemini, Mercado Pago e Banco Central de mentira.
// Não usa chave, não gera custo e nada sai deste computador.
//   MIRROR_TEST_DENO=<caminho do deno> node --test brisa-bridge.test.mjs
import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { rmSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { SERVICE } from "./db.mjs";
import { SERVICE_KEY, startLocalServer } from "./local-server.mjs";
import { says, startProviders, USAGE, wants } from "./providers.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const FUNCTION = path.join(here, "../../functions/ai-gateway/index.ts");
const IMPORTS = path.join(os.tmpdir(), `espelho-imports-${process.pid}.json`);
const JPEG = `/9j/${Buffer.from("tela do celular".repeat(20)).toString("base64").replace(/=+$/, "")}`;
const REAL = 1_000_000;

let local, fake, deno, gateway, log = "";
const freePort = () => new Promise(resolve => { const s = http.createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => resolve(port)); }); });

before(async () => {
  local = await startLocalServer();
  fake = await startProviders();
  const port = await freePort();
  gateway = `http://127.0.0.1:${port}/ai-gateway`;
  writeFileSync(IMPORTS, JSON.stringify({ imports: { "https://deno.land/std@0.168.0/http/server.ts": pathToFileURL(path.join(here, "deno-serve.ts")).href } }));
  deno = spawn(process.env.MIRROR_TEST_DENO || "deno", ["run", "--no-config", "--no-lock", "--node-modules-dir=none", `--import-map=${IMPORTS}`, "--allow-net=127.0.0.1", "--allow-env", FUNCTION], {
    env: {
      ...process.env, NO_COLOR: "1", DENO_SERVE_ADDRESS: `tcp:127.0.0.1:${port}`,
      SUPABASE_URL: local.url, SUPABASE_ANON_KEY: "publica", SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
      GOOGLE_GENERATIVE_AI_API_KEY: "", GEMINI_API_KEY: "chave-gemini", MERCADO_PAGO_ACCESS_TOKEN: "chave-pix",
      GEMINI_BASE_URL: fake.url, MERCADO_PAGO_BASE_URL: fake.url, PTAX_BASE_URL: fake.url,
    },
  });
  for (const stream of [deno.stdout, deno.stderr]) stream.on("data", data => { log += data; });
  for (let i = 0; i < 300 && !/Listening/.test(log); i++) await new Promise(resolve => setTimeout(resolve, 200));
  assert.match(log, /Listening/, `a função não subiu:\n${log}`);
});
after(async () => {
  deno?.kill();
  rmSync(IMPORTS, { force: true });
  await fake?.close();
  await local?.close();
});
beforeEach(async () => {
  fake.asked.length = 0;
  fake.answer = () => says("Pronto.");
  fake.dollar = null;
  await local.db.pool.query("UPDATE public.brisa_credit_settings SET access = 'all', dollar = 5, dollar_on = current_date - 3, dollar_checked_at = now(), health_alarm = false");
});

async function call(route, token, body) {
  const response = await fetch(`${gateway}/brisa-celular${route}`, { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  return { http: response.status, ...await response.json() };
}
const ask = (text, image = JPEG) => ({ type: "user_input", content: [{ type: "text", text }, ...(image ? [{ type: "image", data: image }] : [])] });
async function ready({ granted = true, cents = 1000 } = {}) {
  const { who, session: { access_token: token, user } } = await local.account({ doctor: true });
  const { session, code } = await local.db.rpc(who, "phone_mirror_create");
  const phone = await local.db.rpc(null, "phone_mirror_claim", { p_code: code });
  const allow = p_granted => local.db.rpc(null, "phone_mirror_device_brisa", { p_session: session, p_secret: phone.secret, p_granted });
  if (granted) await allow(true);
  if (cents) await local.db.rpc(SERVICE, "brisa_credit_adjust", { p_user: who.sub, p_cents: cents, p_note: "teste" });
  return { who, token, session, email: user.email, allow, step: (steps, extra) => call("/passo", token, { session, mode: "age", model: "carbon", steps, ...extra }) };
}

test("sem login, sem autorização no celular ou sem saldo, nada chega ao Gemini", async () => {
  const mirror = await ready({ granted: false, cents: 0 });
  assert.deepEqual(await call("/passo", null, {}), { http: 401, error: "sign_in_required" });
  assert.deepEqual(await mirror.step([ask("Oi")]), { http: 403, error: "brisa_not_authorized" });
  await mirror.allow(true);
  assert.deepEqual(await mirror.step([ask("Oi")]), { http: 403, error: "no_credit" });
  const other = await ready();
  assert.deepEqual(await call("/passo", other.token, { session: mirror.session, mode: "age", model: "carbon", steps: [ask("Oi")] }), { http: 403, error: "not_found" });
  await local.db.pool.query("UPDATE public.brisa_credit_settings SET access = 'off'");
  assert.equal((await other.step([ask("Oi")])).error, "brisa_off");
  assert.equal(fake.asked.length, 0);
});

test("um passo: vai só a tela e a conversa, volta a ação, e sai do saldo o custo com 10%", async () => {
  const mirror = await ready();
  fake.answer = () => wants(["click", { x: 500, y: 250, intent: "Abrindo a conversa" }]);
  const first = await mirror.step([ask("Responda a Ana")]);
  assert.equal(first.http, 200);
  assert.deepEqual(first.steps.map(s => s.type), ["thought", "function_call"]);
  const usd = (2000 * 4 + 4000 * 0.2 + 250 * 20) / 1e6;
  assert.equal(first.charged, Math.ceil(usd * 5 * 1.1 / (1 - 0.0099) * REAL));
  assert.equal(first.balance, 10 * REAL - first.charged);

  const { headers, body } = fake.asked[0];
  assert.equal(headers["x-goog-api-key"], "chave-gemini");
  assert.deepEqual([body.model, body.store, body.generation_config.thinking_level], ["gemini-4-carbon", false, "low"]);
  assert.deepEqual(body.tools.map(t => t.name ?? `${t.type}:${t.environment}`), ["computer_use:mobile", "pedir_ajuda", "limpar_campo"]);
  assert.equal(body.tools[0].enable_prompt_injection_detection, true);
  assert.deepEqual(body.input[0].content[1], { type: "image", data: JPEG, mime_type: "image/jpeg", resolution: "ultra_high" });
  assert.match(body.system_instruction, /assistente virtual[^]*não faz diagnóstico[^]*CFM 2\.336\/2023[^]*Hoje é /);
  const sent = JSON.stringify(fake.asked[0]);
  for (const secret of [mirror.email, mirror.session, mirror.who.sub, mirror.token]) assert.ok(!sent.includes(secret), "dado que identifica a conta");

  // O passo seguinte devolve ao modelo o que ele escreveu, igual.
  const result = { type: "function_result", call_id: first.steps[1].id, name: "click", result: [{ type: "text", text: "{}" }, { type: "image", data: JPEG }] };
  const second = await mirror.step([ask("Responda a Ana"), ...first.steps, result], { model: "helium" });
  assert.equal(second.http, 200);
  assert.deepEqual(fake.asked[1].body.input.slice(1, 3), first.steps);
  assert.equal(fake.asked[1].body.model, "gemini-helium");
  assert.ok(second.charged < first.charged / 2);
});

test("ela só avalia se uma mensagem é grave com o alarme de saúde ligado", async () => {
  const mirror = await ready();
  for (const on of [false, true]) {
    await local.db.pool.query("UPDATE public.brisa_credit_settings SET health_alarm = $1", [on]);
    assert.equal((await call("/saldo", mirror.token, {})).health_alarm, on);
    for (const mode of ["age", "orienta"]) {
      await mirror.step([ask("Veja o que chegou")], { mode });
      const { system_instruction, tools = [] } = fake.asked.at(-1).body;
      assert.match(system_instruction, /não responde dúvida clínica/);
      assert.deepEqual([/sinal de urgência/, /Não avalie se uma mensagem é grave/].map(said => said.test(system_instruction)), [on, !on]);
      assert.equal(/urgente/.test(JSON.stringify(tools)), on && mode === "age");
    }
  }
});

test("no celular que só mostra a tela, ela orienta sem ferramentas", async () => {
  const mirror = await ready();
  assert.equal((await mirror.step([ask("Como respondo?")], { mode: "orienta" })).http, 200);
  const { body } = fake.asked[0];
  assert.deepEqual([body.tools, body.generation_config.thinking_level, body.input[0].content[1].resolution], [undefined, "medium", "high"]);
  assert.match(body.system_instruction, /não tem como tocar/);
});

test("pedido malformado não chega ao Gemini nem mexe no saldo", async () => {
  const mirror = await ready();
  const call_ = { type: "function_call", id: "a", name: "click", arguments: {} };
  for (const steps of [
    [], "x", [null], [{ type: "outra" }], [ask("Oi"), call_], [call_, ask("Oi")], [ask("a".repeat(6001))], [ask("Oi", "iVBORw0KGgo=")], [ask("Oi", `data:image/jpeg;base64,${JPEG}`)],
    [ask("Oi", `/9j/${"A".repeat(900_001)}`)], Array(11).fill(ask("Oi")), [ask("Oi"), { type: "function_result", call_id: 1, name: "click", result: [{ type: "text", text: "{}" }] }],
    [{ type: "user_input", content: "Oi" }],
  ]) assert.deepEqual(await mirror.step(steps), { http: 400, error: "invalid_request" });
  for (const extra of [{ mode: "root" }, { model: "toString" }, { session: "x" }]) assert.equal((await mirror.step([ask("Oi")], extra)).http, 400);
  assert.equal(fake.asked.length, 0);
  assert.equal((await call("/saldo", mirror.token, {})).balance, 10 * REAL);
});

test("Gemini fora do ar, cheio ou que recusa: sai o aviso certo e só se paga o que foi usado", async () => {
  const mirror = await ready();
  for (const [status, error] of [[429, "brisa_busy"], [503, "brisa_busy"], [400, "brisa_failed"]]) {
    fake.answer = () => [status, { error: { code: "erro_de_teste", message: "erro que cita pedido-secreto" } }];
    assert.deepEqual(await mirror.step([ask("pedido-secreto")]), { http: 502, error, charged: 0, balance: 10 * REAL });
  }
  fake.answer = () => [200, { status: "failed", steps: [], usage: {} }];
  assert.deepEqual(await mirror.step([ask("Oi")]), { http: 502, error: "refused", charged: 0, balance: 10 * REAL });
  fake.answer = () => [200, { status: "incomplete", steps: [], usage: USAGE }];
  const cut = await mirror.step([ask("Oi")]);
  assert.deepEqual([cut.error, cut.charged > 0], ["brisa_cut", true]);
  assert.match(log, /Gemini recusou: 429 erro_de_teste/);
  for (const content of ["pedido-secreto", JPEG.slice(0, 60), mirror.email, mirror.token]) assert.ok(!log.includes(content), `apareceu no registro: ${content}`);
});

test("saldo no fim: a resposta encolhe para caber, e o passo que não cabe nem começa", async () => {
  const mirror = await ready({ cents: 50 });
  assert.equal((await mirror.step([ask("Oi")])).http, 200);
  const { max_output_tokens } = fake.asked[0].body.generation_config;
  assert.ok(max_output_tokens >= 1000 && max_output_tokens < 8192, String(max_output_tokens));
  const poor = await ready({ cents: 10 });
  assert.equal((await poor.step([ask("Oi")])).error, "no_credit");
  assert.equal((await poor.step([ask("Oi")], { model: "helium" })).http, 200);
});

test("duas janelas ao mesmo tempo: um passo por vez", async () => {
  const mirror = await ready();
  fake.answer = async () => { await new Promise(resolve => setTimeout(resolve, 500)); return says("Pronto."); };
  const both = await Promise.all([mirror.step([ask("Oi")]), mirror.step([ask("Oi")])]);
  assert.deepEqual(both.map(r => r.error ?? "ok").sort(), ["ok", "step_running"]);
});

test("recarga por Pix: o aviso do Mercado Pago credita uma vez, e um aviso falso não credita nada", async () => {
  const mirror = await ready({ cents: 0 });
  assert.equal((await call("/recarga", mirror.token, { cents: "2000" })).http, 400);
  assert.equal((await call("/recarga", mirror.token, { cents: 500 })).error, "invalid_amount");
  assert.equal((await call("/recarga", null, { cents: 2000 })).http, 401);
  const pix = await call("/recarga", mirror.token, { cents: 2000 });
  assert.match(pix.qr_code, /^pix-copia-e-cola/);
  const [id, payment] = [...fake.payments].at(-1);
  assert.deepEqual([payment.transaction_amount, payment.payment_method_id, payment.payer, payment.external_reference], [20, "pix", { email: mirror.email }, `brisa_credito:${pix.topup}`]);
  assert.equal(payment.description, "Créditos da Enfª Brisa — Planta y Raiz");
  assert.equal(payment.notification_url, `${local.url}/functions/v1/ai-gateway/brisa-celular/aviso`);
  assert.equal(payment.headers["x-idempotency-key"], `brisa-credito-${pix.topup}`);

  const notice = (data, query = "") => call(`/aviso${query}`, null, data);
  // Aviso antes de pagar, de pagamento que não é daqui, ou malformado.
  for (const [data, query] of [[{ data: { id } }], [{ data: { id: "123" } }], [{}, "?id=../users"], [null, ""]]) assert.equal((await notice(data, query)).http, 200);
  assert.deepEqual((await call("/saldo", mirror.token, {})).pending, { topup: pix.topup, cents: 2000 });
  fake.mark(id, "approved");
  for (let i = 0; i < 3; i++) assert.equal((await notice({ type: "payment", data: { id } })).http, 200);
  assert.equal((await notice({}, `?topic=payment&id=${id}`)).http, 200);
  const after = await call("/saldo", mirror.token, {});
  assert.deepEqual([after.balance, after.pending], [20 * REAL, null]);
  fake.mark(id, "refunded");
  await notice({ data: { id } });
  assert.equal((await call("/saldo", mirror.token, {})).balance, 0);
});

test("se o aviso não chegar, abrir o saldo confere o Pix", async () => {
  const mirror = await ready({ cents: 0 });
  await call("/recarga", mirror.token, { cents: 5000 });
  const [id] = [...fake.payments].at(-1);
  assert.equal((await call("/saldo", mirror.token, {})).balance, 0);
  fake.mark(id, "approved");
  assert.equal((await call("/saldo", mirror.token, {})).balance, 50 * REAL);
});

test("um Pix de valor diferente do pedido não credita", async () => {
  const mirror = await ready({ cents: 0 });
  await call("/recarga", mirror.token, { cents: 1000 });
  const [id, payment] = [...fake.payments].at(-1);
  fake.payments.set(id, { ...payment, transaction_amount: 0.01, status: "approved" });
  assert.equal((await call("/saldo", mirror.token, {})).balance, 0);
  assert.match(log, /recarga não conferiu: topup_mismatch/);
});

test("o preço acompanha o dólar do Banco Central, e a falha dele não esconde o saldo", async () => {
  const mirror = await ready();
  const old = () => local.db.pool.query("UPDATE public.brisa_credit_settings SET dollar_checked_at = 'epoch'");
  await old();
  assert.equal((await call("/saldo", mirror.token, {})).dollar, 5);
  const { rows } = await local.db.pool.query("SELECT (current_date - 1)::text AS day");
  fake.dollar = { cotacaoVenda: 5.5, dataHoraCotacao: `${rows[0].day} 13:05:00.1` };
  assert.equal((await call("/saldo", mirror.token, {})).dollar, 5, "conferido há pouco: não pergunta de novo");
  await old();
  const seen = await call("/saldo", mirror.token, {});
  assert.deepEqual([seen.dollar, seen.dollar_on, seen.margin, seen.open], [5.5, rows[0].day, 0.1, true]);
  const dear = Date.now() >= Date.UTC(2027, 0, 12) ? 1.25 : 1;
  assert.deepEqual(seen.prices.carbon, { input: Math.round(4 * dear * 5.5 * 1.1 / 0.9901 * 100) / 100, cached: 1.22, output: 122.21 });
});

test("as rotas antigas da função continuam iguais", async () => {
  const status = await fetch(`${gateway}/status`);
  assert.equal((await status.json()).status, "ok");
  assert.equal((await fetch(`${gateway}/logs`)).status, 401);
  assert.equal((await fetch(`${gateway}/brisa-celular/passo`, { method: "OPTIONS" })).headers.get("access-control-allow-origin"), "*");
  assert.equal((await fetch(`${gateway}/brisa-celular/passo`)).status, 405);
  assert.equal((await call("/outra", "x.y.z", {})).http, 404);
});
