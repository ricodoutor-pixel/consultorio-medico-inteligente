// Palco comum dos testes com navegador: a página de produção (dist/) no Chrome, com as funções SQL reais por trás.
// Nada sai deste computador: o endereço do Supabase é desviado para o servidor local e qualquer outro é bloqueado.
//   npx vite build     e depois     MIRROR_TEST_DEPS=<pasta com pg, playwright-core e jsqr> node --test <arquivo>
// Para conferir uma mudança sem refazer o build: MIRROR_TEST_SITE=http://127.0.0.1:<porta do "vite dev">
import assert from "node:assert/strict";
import http from "node:http";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { startLocalServer } from "./local-server.mjs";
import { startProviders } from "./providers.mjs";

const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../../dist");
const deps = createRequire(path.join(process.env.MIRROR_TEST_DEPS || process.cwd(), "package.json"));
const { chromium } = deps("playwright-core");
const jsQR = deps.resolve("jsqr");
const SHOTS = process.env.MIRROR_TEST_SHOTS;
const SUPABASE = "wodtrijccrliolbsvtyk.supabase.co";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".webp": "image/webp", ".png": "image/png", ".woff2": "font/woff2", ".txt": "text/plain" };

export const BRIDGE = "https://ponte.exemplo.test/mirror-assist";
/** Quadrantes da tela de teste, na ordem em que se lê: um corte, giro errado ou deformação troca as cores. */
export const COLORS = ["vermelho", "verde", "azul", "amarelo"];

export const mirror = page => page.getByRole("region", { name: "Janela de espelhamento" });
/** Quanto esperar por cada coisa: veja phone.mjs. */
const SLOW = Number(process.env.MIRROR_TEST_SLOW ?? 1);
/** Quantos cenários ao mesmo tempo: num computador sem folga, um. */
export const AT_ONCE = { concurrency: SLOW > 1 ? 1 : 2 };
export const status = (page, text, timeout = 10_000) => page.getByRole("status").filter({ hasText: text }).waitFor({ timeout: timeout * SLOW });
/** Numa falha, conta o que cada página aberta disse, e quando. */
export async function tell(pages, name) {
  for (const page of pages) console.log(`  ${name}:\n${(await page.evaluate(() => window.trail.slice(-25)).catch(() => ["página fechada"])).map(line => `    ${line}`).join("\n")}`);
}
export const shot = (page, name) => SHOTS ? page.screenshot({ path: path.join(SHOTS, `${name}.png`) }) : undefined;
export const codeOf = url => url.match(/^http:\/\/127\.0\.0\.1:\d+\/espelhamento\/celular#s=([a-f0-9]{32})$/)?.[1];

export const commands = page => page.getByRole("region", { name: "Comandos no celular" });
/** O que chegou ao celular, sem os dados que o porteiro dele confere (CommandGateTest). */
export const received = phone => phone.evaluate(() => window.phone.orders.map(({ t, session, epoch, seq, tick, geometry, ...order }) => order));
export const near = (got, expected) => assert.ok(Object.entries(expected).every(([name, value]) => Math.abs(got[name] - value) < 0.01), JSON.stringify(got));
/** Onde está, na página, um ponto da imagem, de 0 a 1: em pé, a largura dela é 45% da altura da janela. */
export async function aim(page) {
  const box = await mirror(page).boundingBox();
  return (x, y) => [box.x + box.width / 2 + (x - 0.5) * 0.45 * box.height, box.y + box.height * y];
}
/**
 * O clique da pessoa que confirma. A pergunta só o aceita depois de um instante; antes disso, o Playwright insistiria
 * rolando a página, o que o mouse de uma pessoa não faz, e o clique seguinte cairia fora da imagem.
 */
export async function confirm(button) {
  await button.and(button.page().locator(":enabled")).waitFor();
  await button.click();
}
/** Espera uma condição que depende do servidor ou de outra página. */
export async function until(check, what, limit = 10_000) {
  for (const end = Date.now() + limit * SLOW; Date.now() < end; await sleep(100)) if (await check()) return;
  assert.fail(`não aconteceu a tempo: ${what}`);
}

async function serveBuild() {
  assert.ok(existsSync(path.join(dist, "index.html")), "rode antes: npx vite build");
  const site = http.createServer((request, response) => {
    const file = path.join(dist, decodeURIComponent(new URL(request.url, "http://local").pathname));
    const found = file.startsWith(dist) && existsSync(file) && statSync(file).isFile() ? file : path.join(dist, "index.html");
    response.writeHead(200, { "content-type": TYPES[path.extname(found)] ?? "application/octet-stream" });
    response.end(readFileSync(found));
  });
  await new Promise(resolve => site.listen(0, "127.0.0.1", resolve));
  return site;
}

/**
 * `port` fixa a do servidor local, que o aplicativo Android já traz gravada; `flags` são opções extras do Chrome.
 * `hiddenAddress` deixa o Chrome como o de qualquer pessoa: ele esconde do outro lado o endereço deste computador.
 * `brisa` abre a Enfª Brisa para todas as contas, com o alarme de saúde, o servidor dela de verdade e o Gemini e o Pix de
 * mentira.
 */
export async function openStage({ port, flags = [], hiddenAddress = false, brisa = false } = {}) {
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  const providers = brisa ? await startProviders() : null;
  const local = await startLocalServer(port, providers);
  if (brisa) await local.db.pool.query("UPDATE public.brisa_credit_settings SET access = 'all', health_alarm = true");
  const site = process.env.MIRROR_TEST_SITE ? null : await serveBuild();
  const origin = process.env.MIRROR_TEST_SITE ?? `http://127.0.0.1:${site.address().port}`;
  // Sem mDNS, as duas pontas se encontram por 127.0.0.1/rede local mesmo com a internet bloqueada: o emulador, atrás do
  // roteador dele, só alcança este computador se souber o endereço.
  const browser = await chromium.launch({ channel: "chrome", args: [...(hiddenAddress ? [] : ["--disable-features=WebRtcHideLocalIpsWithMdns"]), "--autoplay-policy=no-user-gesture-required", ...flags] });
  /** Páginas em branco: celular simulado, leitura do QR e comparação de imagens. */
  const blank = await browser.newContext();
  /** O que a página enviou à ponte do Claude, que tem teste próprio (bridge.test.mjs). */
  const asked = [];

  async function open(options = {}, account) {
    const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, locale: "pt-BR", serviceWorkers: "block", ...options });
    const forward = async route => {
      const url = new URL(route.request().url());
      if (url.origin === origin || url.protocol === "data:") return route.continue();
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
    context.setDefaultTimeout(15_000 * SLOW);
    // Cada aviso da página, com a hora: numa falha, diz se a imagem parou ou se o clique se perdeu.
    await context.addInitScript(() => {
      const trail = window.trail = [];
      let last = "";
      new MutationObserver(() => {
        const now = [...document.querySelectorAll("[role=status]")].map(element => element.textContent).join(" | ");
        if (now !== last) trail.push(`${(performance.now() / 1_000).toFixed(1)} s: ${last = now}`);
      }).observe(document, { childList: true, characterData: true, subtree: true });
      document.addEventListener("pointerdown", event => trail.push(`${(event.timeStamp / 1_000).toFixed(1)} s: clique em ${event.target.dataset.testid ?? event.target.textContent.slice(0, 30)}`), true);
    });
    const page = await context.newPage();
    page.errors = [];
    page.on("pageerror", error => page.errors.push(String(error)));
    return page;
  }

  /** Lê o QR Code como ele aparece na tela, a partir da imagem da página. */
  async function readQr(page) {
    const qr = mirror(page).getByRole("img", { name: /QR Code/ });
    await qr.waitFor();
    const png = (await qr.screenshot()).toString("base64");
    const reader = await blank.newPage();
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

  /** Celular simulado (simulated-phone.js) que leu este código. */
  async function phoneFor(code, server = local.url, relay = false) {
    const phone = await blank.newPage();
    await phone.addScriptTag({ path: fileURLToPath(new URL("simulated-phone.js", import.meta.url)) });
    const reply = await phone.evaluate(args => window.startPhone(...args), [server, code, relay]);
    return { phone, reply };
  }

  /** Um médico com a tela do celular dele já ao vivo na página. */
  async function live(options, account) {
    account ??= await local.account({ doctor: true });
    const page = await open(options, account);
    await page.goto(`${origin}/espelhamento`);
    const code = codeOf(await readQr(page));
    const { phone, reply } = await phoneFor(code);
    await phone.evaluate(() => window.phone.transmit());
    await status(page, "ao vivo");
    return { account, page, code, phone, reply };
  }

  return {
    local, origin, blank, asked, open, readQr, phoneFor, live, providers,
    pages: () => browser.contexts().filter(context => context !== blank).flatMap(context => context.pages()),
    async close() {
      await browser.close();
      site?.closeAllConnections();
      site?.close();
      await local.close();
      await providers?.close();
    },
  };
}

/** A página continua a de produção: só o navegador deixa de oferecer caminhos diretos, como numa rede restrita. */
export const onlyRelay = page => page.addInitScript(() => {
  const Real = RTCPeerConnection;
  window.RTCPeerConnection = class extends Real { constructor(config) { super({ ...config, iceTransportPolicy: "relay" }); window.connection = this; } };
});
/** Por onde o vídeo está passando de fato: o par em uso, que numa rede real pode ainda não constar como escolhido. */
export const route = page => page.evaluate(async () => {
  const all = [...(await window.connection.getStats()).values()];
  const side = id => all.find(entry => entry.id === id);
  const pair = side(all.find(entry => entry.type === "transport").selectedCandidatePairId);
  return { here: side(pair.localCandidateId).candidateType, there: side(pair.remoteCandidateId).candidateType, by: side(pair.localCandidateId).relayProtocol };
});
/** O Chrome não usa o próprio computador (127.0.0.1) como caminho de rede, e o TURN de teste costuma estar nele. */
export const LOOPBACK = "--allow-loopback-in-peer-connection";

const nameOf = ([r, g, b]) => Math.max(r, g, b) < 30 ? "preto" : r > 170 && g > 150 ? "amarelo" : r > g && r > b ? "vermelho" : g > b ? "verde" : "azul";
/** Janela quadrada, vídeo inteiro dentro dela e cada cor no seu lugar. */
export const picture = async page => {
  const { colors, ...seen } = await page.evaluate(() => {
    const video = document.querySelector("video");
    const box = video.parentElement.getBoundingClientRect();
    const canvas = new OffscreenCanvas(video.videoWidth, video.videoHeight);
    const paint = canvas.getContext("2d");
    paint.drawImage(video, 0, 0);
    return {
      square: Math.abs(box.width - box.height) < 1, fit: getComputedStyle(video).objectFit, vertical: video.videoHeight > video.videoWidth,
      ratio: Math.round(100 * Math.max(video.videoWidth, video.videoHeight) / Math.min(video.videoWidth, video.videoHeight)),
      colors: [[.25, .25], [.75, .25], [.25, .75], [.75, .75]].map(([x, y]) => [...paint.getImageData(Math.floor(video.videoWidth * x), Math.floor(video.videoHeight * y), 1, 1).data]),
    };
  });
  return { ...seen, colors: colors.map(nameOf) };
};
/** Uma imagem que saiu da página, em base64: o tamanho e as mesmas quatro cores, ou as de outros pontos dela, de 0 a 1. */
export const jpeg = async (blank, data, points = [[.25, .25], [.75, .25], [.25, .75], [.75, .75]]) => {
  const page = await blank.newPage();
  const { colors, ...seen } = await page.evaluate(async ([data, points]) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${data}`)).blob());
    const { width, height } = bitmap;
    const paint = new OffscreenCanvas(width, height).getContext("2d");
    paint.drawImage(bitmap, 0, 0);
    return { width, height, colors: points.map(([x, y]) => [...paint.getImageData(Math.floor(width * x), Math.floor(height * y), 1, 1).data]) };
  }, [data, points]);
  await page.close();
  return { ...seen, colors: colors.map(nameOf) };
};
