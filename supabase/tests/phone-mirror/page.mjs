// Palco comum dos testes com navegador: a página de produção (dist/) no Chrome, com as funções SQL reais por trás.
// Nada sai deste computador: o endereço do Supabase é desviado para o servidor local e qualquer outro é bloqueado.
//   npx vite build     e depois     MIRROR_TEST_DEPS=<pasta com pg, playwright-core e jsqr> node --test <arquivo>
// Para conferir uma mudança sem refazer o build: MIRROR_TEST_SITE=http://127.0.0.1:<porta do "vite dev">
import assert from "node:assert/strict";
import http from "node:http";
import path from "node:path";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { startLocalServer } from "./local-server.mjs";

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
export const status = (page, text, timeout = 10_000) => page.getByRole("status").filter({ hasText: text }).waitFor({ timeout });
export const shot = (page, name) => SHOTS ? page.screenshot({ path: path.join(SHOTS, `${name}.png`) }) : undefined;
export const codeOf = url => url.match(/^http:\/\/127\.0\.0\.1:\d+\/espelhamento\/celular#s=([a-f0-9]{32})$/)?.[1];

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
 */
export async function openStage({ port, flags = [], hiddenAddress = false } = {}) {
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  const local = await startLocalServer(port);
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
    context.setDefaultTimeout(15_000);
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

  return {
    local, origin, blank, asked, open, readQr,
    pages: () => browser.contexts().filter(context => context !== blank).flatMap(context => context.pages()),
    async close() {
      await browser.close();
      site?.closeAllConnections();
      site?.close();
      await local.close();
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

/** Janela quadrada, vídeo inteiro dentro dela e cada cor no seu lugar. */
export const picture = page => page.evaluate(() => {
  const video = document.querySelector("video");
  const box = video.parentElement.getBoundingClientRect();
  const canvas = new OffscreenCanvas(video.videoWidth, video.videoHeight);
  const paint = canvas.getContext("2d");
  paint.drawImage(video, 0, 0);
  const at = (x, y) => {
    const [r, g, b] = paint.getImageData(Math.floor(video.videoWidth * x), Math.floor(video.videoHeight * y), 1, 1).data;
    return Math.max(r, g, b) < 30 ? "preto" : r > 170 && g > 150 ? "amarelo" : r > g && r > b ? "vermelho" : g > b ? "verde" : "azul";
  };
  return {
    square: Math.abs(box.width - box.height) < 1, fit: getComputedStyle(video).objectFit, vertical: video.videoHeight > video.videoWidth,
    ratio: Math.round(100 * Math.max(video.videoWidth, video.videoHeight) / Math.min(video.videoWidth, video.videoHeight)),
    colors: [at(.25, .25), at(.75, .25), at(.25, .75), at(.75, .75)],
  };
});
