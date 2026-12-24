// A função mirror-assist de verdade (no Deno), com as funções SQL reais e um servidor local no lugar da API da Anthropic.
// Não usa chave, não gera custo e nada sai deste computador.
//   MIRROR_TEST_DENO=<caminho do deno> node --test bridge.test.mjs
import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { startLocalServer } from "./local-server.mjs";

const FUNCTION = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../functions/mirror-assist/index.ts");
const IMAGE = `/9j/${Buffer.from("tela do celular".repeat(20)).toString("base64").replace(/=+$/, "")}`;
const ORIGIN = "https://plantayraiz.com.br";

let local, claude, deno, bridge, log = "";
let received = [];
let answer;

const freePort = () => new Promise(resolve => { const s = http.createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => resolve(port)); }); });
const message = extra => ({ id: "msg_teste", type: "message", role: "assistant", model: "claude-opus-5-6", content: [{ type: "thinking", thinking: "", signature: "x" }, { type: "text", text: "1. Toque em Configurações." }], stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 1400, output_tokens: 60 }, ...extra });

before(async () => {
  local = await startLocalServer();
  await local.db.pool.query("INSERT INTO vault.secrets_plain VALUES ('MIRROR_ASSIST_URL', 'https://ponte.exemplo.test')");
  claude = http.createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    received.push({ url: request.url, headers: request.headers, body: JSON.parse(Buffer.concat(chunks)) });
    const [status, body] = answer();
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(body));
  });
  await new Promise(resolve => claude.listen(0, "127.0.0.1", resolve));
  const port = await freePort();
  bridge = `http://127.0.0.1:${port}`;
  deno = spawn(process.env.MIRROR_TEST_DENO || "deno", ["run", "--no-config", "--node-modules-dir=none", "--allow-net=127.0.0.1", "--allow-env", FUNCTION], {
    env: {
      ...process.env, NO_COLOR: "1", DENO_SERVE_ADDRESS: `tcp:127.0.0.1:${port}`, SUPABASE_URL: local.url, SUPABASE_ANON_KEY: "publica",
      ANTHROPIC_API_KEY: "chave-de-teste", ANTHROPIC_BASE_URL: `http://127.0.0.1:${claude.address().port}`,
    },
  });
  for (const stream of [deno.stdout, deno.stderr]) stream.on("data", data => { log += data; });
  for (let i = 0; i < 200 && !/Listening/.test(log); i++) await new Promise(resolve => setTimeout(resolve, 200));
  assert.match(log, /Listening/, `a função não subiu:\n${log}`);
});
after(async () => {
  deno?.kill();
  claude?.closeAllConnections();
  claude?.close();
  await local?.close();
});
beforeEach(() => { received = []; answer = () => [200, message()]; });

async function transmission() {
  const { who, session } = await local.account({ doctor: true });
  const created = await local.db.rpc(who, "phone_mirror_create");
  const phone = await local.db.rpc(null, "phone_mirror_claim", { p_code: created.code });
  return {
    who, id: created.session, token: session.access_token, email: session.user.email,
    consent: p_granted => local.db.rpc(null, "phone_mirror_device_assist", { p_session: phone.session, p_secret: phone.secret, p_granted }),
  };
}
async function ask(token, body) {
  const response = await fetch(bridge, { method: "POST", headers: { origin: ORIGIN, "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  assert.equal(response.headers.get("access-control-allow-origin"), ORIGIN);
  return { status: response.status, ...await response.json() };
}

test("sem consentimento no celular, com outra conta ou depois de retirar, nenhuma imagem chega ao Claude", async () => {
  const mirror = await transmission();
  const request = { session: mirror.id, question: "Como aumento a letra?", image: IMAGE };
  assert.deepEqual(await ask(null, request), { status: 401, error: "sign_in_required" });
  assert.deepEqual(await ask(mirror.token, request), { status: 403, error: "assist_not_authorized" });
  await mirror.consent(true);
  const stranger = await transmission();
  await stranger.consent(true);
  assert.deepEqual(await ask(stranger.token, request), { status: 403, error: "not_found" });
  await mirror.consent(false);
  assert.deepEqual(await ask(mirror.token, request), { status: 403, error: "assist_not_authorized" });
  await mirror.consent(true);
  await local.db.pool.query("DELETE FROM auth.sessions WHERE id = $1", [mirror.who.login]);
  assert.equal((await ask(mirror.token, request)).status, 403);
  assert.equal(received.length, 0);
});

test("autorizado: vão só a imagem e as perguntas, para o modelo definido, e volta a orientação", async () => {
  const mirror = await transmission();
  await mirror.consent(true);
  const reply = await ask(mirror.token, { session: mirror.id, question: "E agora?", image: IMAGE, history: [{ question: "Como aumento a letra?", answer: "Abra as Configurações." }] });
  assert.deepEqual(reply, { status: 200, answer: "1. Toque em Configurações.", remaining: 29 });
  assert.equal(received.length, 1);
  const { headers, body } = received[0];
  assert.equal(headers.authorization, "Bearer chave-de-teste", "vai a chave da conta, nunca o login do médico");
  assert.match(headers["anthropic-beta"], /server-side-fallback-2026-07-01/);
  assert.deepEqual([body.model, body.fallbacks, body.output_config, body.tools], ["claude-opus-5-6", "default", { effort: "medium" }, undefined]);
  assert.deepEqual(body.messages.map(m => m.role), ["user", "assistant", "user"]);
  assert.deepEqual(body.messages[2].content, [{ type: "image", source: { type: "base64", media_type: "image/jpeg", data: IMAGE } }, { type: "text", text: "E agora?" }]);
  const sent = JSON.stringify(received[0]);
  for (const secret of [mirror.email, mirror.id, mirror.who.sub, mirror.token]) assert.ok(!sent.includes(secret), "dado que identifica a conta");
});

test("pedido malformado não consome o limite nem chega ao Claude", async () => {
  const mirror = await transmission();
  await mirror.consent(true);
  const good = { session: mirror.id, question: "Onde toco?", image: IMAGE };
  for (const bad of [
    {}, null, { ...good, session: "x" }, { ...good, question: " " }, { ...good, question: "a".repeat(501) }, { ...good, image: "" },
    { ...good, image: "iVBORw0KGgo=" }, { ...good, image: `data:image/jpeg;base64,${IMAGE}` }, { ...good, image: `/9j/${"A".repeat(2_000_001)}` },
    { ...good, history: "x" }, { ...good, history: Array(5).fill({ question: "a", answer: "b" }) }, { ...good, history: [{ question: "a" }] },
  ]) assert.deepEqual(await ask(mirror.token, bad), { status: 400, error: "invalid_request" });
  assert.equal(received.length, 0);
  assert.equal((await ask(mirror.token, good)).remaining, 29);
});

test("recusa e falha do Claude viram aviso, sem repetir conteúdo na resposta nem no registro", async () => {
  const mirror = await transmission();
  await mirror.consent(true);
  const request = { session: mirror.id, question: "pergunta-secreta", image: IMAGE };
  answer = () => [200, message({ content: [], stop_reason: "refusal" })];
  assert.deepEqual(await ask(mirror.token, request), { status: 200, error: "refused", remaining: 29 });
  answer = () => [400, { type: "error", error: { type: "invalid_request_error", message: "erro que cita pergunta-secreta" } }];
  assert.deepEqual(await ask(mirror.token, request), { status: 502, error: "assist_failed" });
  assert.match(log, /falhou: \w* ?400/);
  for (const content of ["pergunta-secreta", IMAGE.slice(0, 60), "Toque em Configurações", mirror.email, mirror.token]) assert.ok(!log.includes(content), `apareceu no registro: ${content}`);
});
