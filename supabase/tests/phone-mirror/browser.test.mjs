// A página de produção (dist/) no Chrome, com as funções SQL reais e WebRTC real, contra um celular simulado.
// Nada sai deste computador: o endereço do Supabase é desviado para o servidor local e qualquer outro é bloqueado.
//   npx vite build     e depois     MIRROR_TEST_DEPS=<pasta com pg, playwright-core e jsqr> node --test browser.test.mjs
// Para conferir uma mudança sem refazer o build: MIRROR_TEST_SITE=http://127.0.0.1:<porta do "vite dev">
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import path from "node:path";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { startLocalServer } from "./local-server.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(here, "../../../dist");
const deps = createRequire(path.join(process.env.MIRROR_TEST_DEPS || process.cwd(), "package.json"));
const { chromium } = deps("playwright-core");
const jsQR = deps.resolve("jsqr");
const SHOTS = process.env.MIRROR_TEST_SHOTS;
const SUPABASE = "wodtrijccrliolbsvtyk.supabase.co";
const BRIDGE = "https://ponte.exemplo.test/mirror-assist";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".webp": "image/webp", ".png": "image/png", ".woff2": "font/woff2", ".txt": "text/plain" };

let local, site, browser, phones;
let origin = process.env.MIRROR_TEST_SITE;
const asked = [];

async function serveBuild() {
  assert.ok(existsSync(path.join(dist, "index.html")), "rode antes: npx vite build");
  site = http.createServer((request, response) => {
    const file = path.join(dist, decodeURIComponent(new URL(request.url, "http://local").pathname));
    const found = file.startsWith(dist) && existsSync(file) && statSync(file).isFile() ? file : path.join(dist, "index.html");
    response.writeHead(200, { "content-type": TYPES[path.extname(found)] ?? "application/octet-stream" });
    response.end(readFileSync(found));
  });
  await new Promise(resolve => site.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${site.address().port}`;
}

before(async () => {
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  local = await startLocalServer();
  origin ??= await serveBuild();
  // Sem mDNS: as duas páginas se encontram por 127.0.0.1/rede local mesmo com a internet bloqueada.
  browser = await chromium.launch({ channel: "chrome", args: ["--disable-features=WebRtcHideLocalIpsWithMdns", "--autoplay-policy=no-user-gesture-required"] });
  phones = await browser.newContext();
});

after(async () => {
  await browser?.close();
  site?.closeAllConnections();
  site?.close();
  await local?.close();
});

async function open(options = {}, account) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, locale: "pt-BR", serviceWorkers: "block", ...options });
  const forward = async route => {
    const url = new URL(route.request().url());
    if (url.origin === origin || url.protocol === "data:") return route.continue();
    // No lugar da ponte do Claude, que tem teste próprio (bridge.test.mjs): guarda o que a página enviou.
    if (url.href === BRIDGE) {
      if (route.request().method() === "POST") asked.push(route.request().postDataJSON());
      return route.fulfill({ json: { answer: "1. Toque em Configurações.\n2. Toque em Tela.", remaining: 29 }, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" } });
    }
    if (url.hostname !== SUPABASE) return route.abort();
    return route.fulfill({ response: await route.fetch({ url: `${local.url}${url.pathname}${url.search}` }) });
  };
  // Fechar a página com um pedido em trânsito é parte dos testes, não uma falha.
  await context.route("**/*", route => forward(route).catch(() => {}));
  await context.routeWebSocket(/^wss:/, socket => socket.close());
  if (account) await context.addInitScript(([key, value]) => localStorage.setItem(key, value), ["sb-wodtrijccrliolbsvtyk-auth-token", JSON.stringify(account.session)]);
  context.setDefaultTimeout(15_000);
  const page = await context.newPage();
  page.errors = [];
  page.on("pageerror", error => page.errors.push(String(error)));
  return page;
}

const mirror = page => page.getByRole("region", { name: "Janela de espelhamento" });
const status = (page, text) => page.getByRole("status").filter({ hasText: text }).waitFor({ timeout: 10_000 });
const shot = (page, name) => SHOTS ? page.screenshot({ path: path.join(SHOTS, `${name}.png`) }) : undefined;

/** Lê o QR Code como ele aparece na tela, a partir da imagem da página. */
async function readQr(page) {
  const qr = mirror(page).getByRole("img", { name: /QR Code/ });
  await qr.waitFor();
  const png = (await qr.screenshot()).toString("base64");
  const reader = await phones.newPage();
  await reader.addScriptTag({ path: jsQR });
  const text = await reader.evaluate(async data => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const canvas = new OffscreenCanvas(bitmap.width + 80, bitmap.height + 80);
    const paint = canvas.getContext("2d");
    paint.fillStyle = "#fff";
    paint.fillRect(0, 0, canvas.width, canvas.height);
    paint.drawImage(bitmap, 40, 40);
    const image = paint.getImageData(0, 0, canvas.width, canvas.height);
    return window.jsQR(image.data, image.width, image.height)?.data ?? null;
  }, png);
  await reader.close();
  return text;
}

const codeOf = url => url.match(/^http:\/\/127\.0\.0\.1:\d+\/espelhamento\/celular#s=([a-f0-9]{32})$/)?.[1];

async function phoneFor(code) {
  const phone = await phones.newPage();
  await phone.addScriptTag({ path: path.join(here, "simulated-phone.js") });
  const reply = await phone.evaluate(([api, value]) => window.startPhone(api, value), [local.url, code]);
  return { phone, reply };
}

async function live(options) {
  const account = await local.account({ doctor: true });
  const page = await open(options, account);
  await page.goto(`${origin}/espelhamento`);
  const code = codeOf(await readQr(page));
  const { phone, reply } = await phoneFor(code);
  await phone.evaluate(() => window.phone.transmit());
  await status(page, "ao vivo");
  await page.waitForFunction(() => document.querySelector("video")?.videoWidth > 0);
  return { account, page, code, phone, reply };
}

/** Janela quadrada, vídeo inteiro dentro dela e cada cor no seu lugar. */
async function picture(page) {
  return page.evaluate(async () => {
    const video = document.querySelector("video");
    const box = video.parentElement.getBoundingClientRect();
    const canvas = new OffscreenCanvas(video.videoWidth, video.videoHeight);
    const paint = canvas.getContext("2d");
    paint.drawImage(video, 0, 0);
    const at = (x, y) => {
      const [r, g, b] = paint.getImageData(Math.floor(video.videoWidth * x), Math.floor(video.videoHeight * y), 1, 1).data;
      return r > 170 && g > 150 ? "amarelo" : r > g && r > b ? "vermelho" : g > b ? "verde" : "azul";
    };
    return {
      square: Math.abs(box.width - box.height) < 1, fit: getComputedStyle(video).objectFit, vertical: video.videoHeight > video.videoWidth,
      ratio: Math.round(100 * Math.max(video.videoWidth, video.videoHeight) / Math.min(video.videoWidth, video.videoHeight)),
      colors: [at(.25, .25), at(.75, .25), at(.25, .75), at(.75, .75)],
    };
  });
}
const COLORS = ["vermelho", "verde", "azul", "amarelo"];
const ended = async phone => (await phone.waitForFunction(() => window.phone.ended, null, { timeout: 10_000 })).jsonValue();

// Em pares: o teste do celular que some passa 30 segundos só esperando.
describe("espelhamento no navegador", { concurrency: 2 }, () => {

test("celular que some sem avisar: a imagem não fica parada como se estivesse ao vivo", async () => {
  const { page, phone, account } = await live();
  await phone.close();
  await status(page, "Reconectando");
  await mirror(page).getByRole("button", { name: "Gerar novo QR Code" }).waitFor({ timeout: 40_000 });
  assert.equal(await page.locator("video").count(), 0);
  const { rows } = await local.db.pool.query("SELECT status FROM public.phone_mirror_sessions WHERE owner_id = $1", [account.who.sub]);
  assert.deepEqual(rows, [{ status: "ended" }]);
  await page.context().close();
});

test("sem login a página não abre; sem ser médico, não há QR Code", async () => {
  const visitor = await open();
  await visitor.goto(`${origin}/espelhamento`);
  await visitor.waitForURL(url => url.pathname === "/login" && url.searchParams.get("redirect") === "/espelhamento");
  const patient = await open({}, await local.account({}));
  await patient.goto(`${origin}/espelhamento`);
  await mirror(patient).getByText("O espelhamento é para médicos e administradores").waitFor();
  assert.equal(await mirror(patient).getByRole("img", { name: /QR Code/ }).count(), 0);
  assert.equal(await mirror(patient).getByRole("button").count(), 0);
  await visitor.context().close();
  await patient.context().close();
});

test("QR Code → autorização → tela ao vivo na janela quadrada → girar → encerrar no computador", async () => {
  const account = await local.account({ doctor: true });
  const page = await open({}, account);
  await page.goto(`${origin}/espelhamento`);
  await status(page, "Aguardando o celular");
  const url = await readQr(page);
  const code = codeOf(url);
  assert.ok(code, `conteúdo do QR: ${url}`);
  await shot(page, "1-qr");

  const { phone, reply } = await phoneFor(code);
  await status(page, "Celular encontrado");
  assert.ok(await mirror(page).getByText(reply.verify_code, { exact: true }).isVisible(), "o mesmo número nos dois lados");
  assert.equal(await page.locator("video").count(), 0, "nada aparece antes da autorização no Android");
  await shot(page, "2-numero");
  assert.deepEqual((await phoneFor(code)).reply, { error: "qr_invalid" }, "segundo celular");

  await phone.evaluate(() => window.phone.transmit());
  await status(page, "ao vivo");
  await page.waitForFunction(() => document.querySelector("video")?.videoWidth > 0);
  assert.deepEqual(await picture(page), { square: true, fit: "contain", vertical: true, ratio: 222, colors: COLORS });
  await shot(page, "3-ao-vivo");

  await phone.evaluate(() => window.phone.turn(1280, 576));
  await page.waitForFunction(() => { const v = document.querySelector("video"); return v.videoWidth > v.videoHeight; });
  await page.waitForTimeout(500);
  assert.deepEqual(await picture(page), { square: true, fit: "contain", vertical: false, ratio: 222, colors: COLORS });
  await shot(page, "4-girado");

  await page.getByRole("button", { name: "Encerrar transmissão" }).click();
  await mirror(page).getByText("Você encerrou a transmissão").waitFor();
  assert.equal(await page.locator("video").count(), 0);
  assert.equal(await ended(phone), "computer_stopped");
  await shot(page, "5-encerrado");
  assert.deepEqual((await phoneFor(code)).reply, { error: "qr_invalid" }, "QR reutilizado depois do fim");

  await page.getByRole("button", { name: "Gerar novo QR Code" }).click();
  await status(page, "Aguardando o celular");
  assert.notEqual(codeOf(await readQr(page)), code);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("encerrar no celular e recusar a autorização aparecem no computador com o motivo", async () => {
  const { page, phone } = await live();
  await phone.evaluate(() => window.phone.end("phone_stopped"));
  await mirror(page).getByText("A transmissão foi encerrada no celular").waitFor();
  assert.equal(await page.locator("video").count(), 0);

  await page.getByRole("button", { name: "Gerar novo QR Code" }).click();
  await status(page, "Aguardando o celular");
  const refused = await phoneFor(codeOf(await readQr(page)));
  await refused.phone.evaluate(() => window.phone.end("permission_denied"));
  await mirror(page).getByText("A transmissão não foi autorizada no celular. Nada foi enviado.").waitFor();
  await page.context().close();
});

test("QR Code vencido é trocado sozinho e o antigo não serve mais", async () => {
  const account = await local.account({ doctor: true });
  const page = await open({}, account);
  await page.goto(`${origin}/espelhamento`);
  const old = codeOf(await readQr(page));
  await local.db.pool.query("UPDATE public.phone_mirror_sessions SET pair_expires_at = now() - interval '1 second' WHERE owner_id = $1", [account.who.sub]);
  assert.deepEqual((await phoneFor(old)).reply, { error: "qr_invalid" });
  await page.waitForFunction(src => { const img = document.querySelector('img[alt^="QR Code"]'); return img && img.src !== src; }, await page.locator('img[alt^="QR Code"]').getAttribute("src"), { timeout: 10_000 });
  const fresh = codeOf(await readQr(page));
  assert.ok(fresh && fresh !== old);
  assert.equal((await phoneFor(fresh)).reply.error, undefined);
  await page.context().close();
});

test("sair da conta, encerrar a sessão de login em outro aparelho ou fechar a página para o celular", async () => {
  const signedOut = await live();
  const other = await signedOut.page.context().newPage();
  await other.goto(`${origin}/robots.txt`);
  // O aviso que o supabase-js manda às outras abas quando a pessoa sai da conta.
  await other.evaluate(() => new BroadcastChannel("sb-wodtrijccrliolbsvtyk-auth-token").postMessage({ event: "SIGNED_OUT", session: null }));
  await signedOut.page.waitForURL(url => url.pathname === "/login");
  assert.equal(await ended(signedOut.phone), "computer_stopped");
  await signedOut.page.context().close();

  const revoked = await live();
  await local.db.pool.query("DELETE FROM auth.sessions WHERE id = $1", [revoked.account.who.login]);
  assert.equal(await ended(revoked.phone), "signed_out");
  await mirror(revoked.page).getByRole("button", { name: "Gerar novo QR Code" }).waitFor();
  assert.equal(await revoked.page.locator("video").count(), 0);
  await revoked.page.context().close();

  const closed = await live();
  await closed.page.close({ runBeforeUnload: false });
  assert.match(await ended(closed.phone), /^(computer_stopped|channel_closed)$/);
  await closed.page.context().close();
});

test("Claude: só com autorização do celular, só a imagem conferida e só depois do clique", async () => {
  const setBridge = "INSERT INTO vault.secrets_plain VALUES ('MIRROR_ASSIST_URL', $1)";
  await local.db.pool.query(setBridge, [BRIDGE]);
  const { page, phone } = await live();
  try {
    const panel = page.getByRole("region", { name: "Orientação do Claude" });
    await panel.getByText("ligue no celular a opção").waitFor();
    assert.equal(await panel.getByRole("button").count(), 0, "o computador não consegue autorizar por conta própria");

    await phone.evaluate(() => window.phone.assist(true));
    await panel.getByLabel(/O que você quer fazer/).fill("Como aumento a letra?");
    await panel.getByRole("button", { name: "Escolher a imagem atual" }).click();
    const preview = panel.getByRole("img", { name: "Imagem escolhida para enviar ao Claude" });
    await preview.waitFor();
    await shot(page, "6-claude-conferir");
    const chosen = await preview.getAttribute("src");
    assert.equal(asked.length, 0, "nada vai antes do clique");
    await panel.getByRole("button", { name: "Conferi, enviar" }).click();
    await panel.getByText("Toque em Configurações").waitFor();
    await shot(page, "7-claude-resposta");
    assert.equal(asked.length, 1);
    assert.deepEqual(Object.keys(asked[0]).sort(), ["history", "image", "question", "session"]);
    assert.equal(`data:image/jpeg;base64,${asked[0].image}`, chosen, "vai exatamente a imagem conferida");
    assert.deepEqual([asked[0].question, asked[0].history], ["Como aumento a letra?", []]);

    await panel.getByLabel(/O que você quer fazer/).fill("E agora?");
    await panel.getByRole("button", { name: "Escolher a imagem atual" }).click();
    await preview.waitFor();
    await phone.evaluate(() => window.phone.assist(false));
    await panel.getByText("ligue no celular a opção").waitFor();
    assert.equal(await preview.count(), 0, "a imagem escolhida é descartada quando a autorização é retirada");
    assert.equal(asked.length, 1);
  } finally {
    await local.db.pool.query("DELETE FROM vault.secrets_plain WHERE name = 'MIRROR_ASSIST_URL'");
  }
  await page.context().close();
});

test("a janela é quadrada e cabe na tela em computador e celular", async () => {
  const account = await local.account({ doctor: true });
  for (const [width, height] of [[1920, 1080], [1366, 768], [1024, 768], [390, 844]]) {
    const page = await open({ viewport: { width, height } }, account);
    await page.goto(`${origin}/espelhamento`);
    assert.ok(codeOf(await readQr(page)), `QR legível em ${width}x${height}`);
    const box = await mirror(page).boundingBox();
    assert.ok(Math.abs(box.width - box.height) < 1, `${width}x${height}: ${box.width}x${box.height}`);
    assert.ok(box.height <= height, `não cabe em ${width}x${height}`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `rolagem lateral em ${width}x${height}`);
    await shot(page, `tela-${width}x${height}`);
    await page.context().close();
  }
});

test("página do celular: tira o código do endereço, abre o aplicativo e orienta a instalar", async () => {
  const code = "0123456789abcdef0123456789abcdef";
  const phone = await open({ userAgent: ANDROID, viewport: { width: 390, height: 844 } });
  await phone.goto(`${origin}/espelhamento/celular#s=${code}`);
  const openApp = phone.getByRole("link", { name: "Abrir no aplicativo" });
  await openApp.waitFor();
  assert.ok(!phone.url().includes(code), "o código não fica no endereço");
  assert.match(await openApp.getAttribute("href"), new RegExp(`^intent://parear\\?s=${code}#Intent;scheme=plantayraizespelho;package=br\\.com\\.plantayraiz\\.espelho;`));
  assert.equal(await phone.getByRole("link", { name: /Baixar para Android/ }).getAttribute("href"), "/app/espelho-planta-y-raiz.apk");
  await shot(phone, "celular-1-abrir");
  // O caminho de volta que o Chrome segue quando o aplicativo não está instalado.
  await phone.goto(`${origin}/espelhamento/celular?instalar=1#s=${code}`);
  await phone.getByRole("heading", { name: "Instale o aplicativo" }).waitFor();
  await shot(phone, "celular-2-instalar");
  // Voltar depois de instalar, com a aba recarregada pelo Android: o código continua lá.
  await phone.reload();
  assert.match(await openApp.getAttribute("href"), new RegExp(code));
  await phone.evaluate(() => sessionStorage.setItem("espelho:qr", sessionStorage.getItem("espelho:qr").replace(/^\d+/, String(Date.now() - 301_000))));
  await phone.reload();
  await phone.getByText("Este QR Code já venceu").waitFor();
  assert.equal(await openApp.count(), 0);
  await phone.context().close();

  const iphone = await open({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1" });
  await iphone.goto(`${origin}/espelhamento/celular#s=${code}`);
  await iphone.getByRole("heading", { name: "Este aparelho não é Android" }).waitFor();
  await iphone.context().close();
});

});
