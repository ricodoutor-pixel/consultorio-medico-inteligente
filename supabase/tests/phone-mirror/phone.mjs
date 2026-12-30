// Dirige um Android ligado por adb: lê o que está na tela, toca, gira e fotografa. Emulador ou aparelho com depuração USB.
//   MIRROR_TEST_ADB=<adb>    MIRROR_TEST_SERIAL=<só se houver mais de um aparelho>
//   MIRROR_TEST_SLOW=3 espera o triplo por cada coisa, para um emulador num computador sem folga
import { execFile } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";

const ADB = process.env.MIRROR_TEST_ADB ?? "adb";
const DEVICE = process.env.MIRROR_TEST_SERIAL ? ["-s", process.env.MIRROR_TEST_SERIAL] : [];
const run = promisify(execFile);
export const SLOW = Number(process.env.MIRROR_TEST_SLOW ?? 1);
const plain = text => text.replace(/&#10;/g, "\n").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

export const adb = async (...args) => (await run(ADB, [...DEVICE, ...args], { maxBuffer: 1 << 26 })).stdout;
export const shell = async command => (await adb("shell", command)).trim();
/** A foto que o próprio Android tira da tela. */
export const photograph = async () => (await run(ADB, [...DEVICE, "exec-out", "screencap", "-p"], { encoding: "buffer", maxBuffer: 1 << 26 })).stdout;

export async function nodes() {
  // O Android recusa a leitura enquanto a tela se mexe: volta vazio, e quem chamou tenta de novo.
  const xml = await shell("uiautomator dump /data/local/tmp/tela.xml >/dev/null 2>&1; cat /data/local/tmp/tela.xml 2>/dev/null; rm -f /data/local/tmp/tela.xml");
  return [...xml.matchAll(/<node ([^>]*)>/g)].map(([, tag]) => {
    const read = name => plain(tag.match(new RegExp(`(?:^| )${name}="([^"]*)"`))?.[1] ?? "");
    const [left, top, right, bottom] = read("bounds").match(/-?\d+/g).map(Number);
    return { text: read("text"), id: read("resource-id"), app: read("package"), checked: read("checked") === "true", x: (left + right) >> 1, y: (top + bottom) >> 1 };
  });
}

/** Espera um texto, um id ou uma condição aparecer; com `scroll`, procura também mais abaixo. */
export async function find(what, { timeout = 15_000, scroll = false } = {}) {
  const match = typeof what === "function" ? what : what instanceof RegExp ? node => what.test(node.text) : node => node.text === what || node.id === what;
  const start = Date.now();
  let seen = [], moving = false;
  // Enquanto a tela rola, vale continuar procurando: num emulador lento, cada leitura pode levar muitos segundos.
  while (Date.now() - start < timeout * SLOW * (moving ? 2 : 1)) {
    const since = Date.now(), before = JSON.stringify(seen);
    seen = await nodes();
    const node = seen.find(match);
    if (node) return node;
    moving = scroll && JSON.stringify(seen) !== before;
    if (scroll && seen.length) await shell("input swipe 300 900 300 500 150");
    // O despejo da tela ocupa o processador do aparelho: um atrás do outro, um emulador lento trava.
    await sleep(Math.max(250, Date.now() - since));
  }
  throw new Error(`não apareceu na tela do celular: ${what}\nna tela: ${seen.map(node => node.text).filter(Boolean).join(" | ")}`);
}

export async function tap(what, options) {
  const { x, y } = await find(what, options);
  await shell(`input tap ${x} ${y}`);
}

/** Gira de verdade a tela inteira: 0 em pé, 1 deitada para a esquerda, 2 de cabeça para baixo, 3 para a direita. */
export const turn = async side => { await shell(`settings put system accelerometer_rotation 0; settings put system user_rotation ${side}`); };

/** Liga ou desliga o Wi-Fi e os dados móveis. No Android 8.0 o adb só desliga o Wi-Fi com root, que os emuladores têm. */
export async function network(on) {
  const word = on ? "enable" : "disable";
  await shell(["wifi", "data"].map(kind => `svc ${kind} ${word} || su 0 svc ${kind} ${word}`).join("; "));
  for (let i = 0; !on && await shell("settings get global wifi_on") !== "0"; i++) {
    if (i === 10) throw new Error("não foi possível desligar o Wi-Fi deste aparelho");
    await sleep(300);
  }
}

/** Tudo que o teste muda no aparelho volta ao que era. */
export async function keepSettings() {
  const names = ["accelerometer_rotation", "user_rotation", "font_scale"];
  const before = await Promise.all(names.map(name => shell(`settings get system ${name}`)));
  return () => shell(names.map((name, i) => before[i] === "null" ? `settings delete system ${name}` : `settings put system ${name} ${before[i]}`).join("; "));
}
