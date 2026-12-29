// O aplicativo com comandos e o serviço dele no Android, para android-control.test.mjs e android-brisa.test.mjs.
// O serviço é ligado por adb, no lugar dos toques da pessoa nas configurações do Android, e volta ao que era no fim.
// Com ele ligado não se usa find(): o `uiautomator` desliga os serviços de acessibilidade enquanto lê a tela.
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { SWITCHING_MS } from "./android.mjs";
import { status } from "./page.mjs";
import { SLOW, shell } from "./phone.mjs";

export const APP = "br.com.plantayraiz.espelho.controle.debug";
export const TARGET = "br.com.plantayraiz.espelho.alvo";
export const SERVICE = `${APP}/br.com.plantayraiz.espelho.ControlService`;

let others = "";
const setServices = list => shell(list
  ? `settings put secure enabled_accessibility_services '${list}'; settings put secure accessibility_enabled 1`
  : "settings delete secure enabled_accessibility_services; settings put secure accessibility_enabled 0");
/** Guarda os outros serviços do aparelho, que continuam como estavam. */
export const noteServices = async () => {
  others = (await shell("settings get secure enabled_accessibility_services")).split(":").filter(name => name && name !== "null" && name !== SERVICE).join(":");
};
export const withoutOurs = () => setServices(others);
export const withOurs = async () => {
  await setServices([others, SERVICE].filter(Boolean).join(":"));
  await waitFor("serviço ligado", async () => /\bservices:\{[^}]*label=Planta y Raiz: comandos/.test(await shell("dumpsys accessibility")));
};

/** Espera uma condição no celular. `explain` diz o que havia na tela se ela não acontecer. */
export async function waitFor(what, check, explain = async () => "", limit = 8_000) {
  for (const end = Date.now() + limit * SLOW; Date.now() < end;) {
    const since = Date.now();
    const value = await check();
    if (value) return value;
    await sleep(Math.max(150, Date.now() - since));
  }
  assert.fail(`não aconteceu: ${what}${await explain()}`);
}

export const finger = ({ x, y }) => shell(`input tap ${Math.round(x)} ${Math.round(y)}`);
/** A atividade que está na frente: aplicativo e nome. */
export const inFrontOf = async () => (await shell("dumpsys activity activities")).match(/\b(?:topResumedActivity=|mResumedActivity: )ActivityRecord\{\S+ u0 ([\w.]+)\/([\w.]+)/)?.slice(1) ?? [];
export const inFront = async () => (await inFrontOf())[0];

/** Botão da tela do espelhamento, pelo despejo do próprio Android. Nulo quando não aparece. Só vale com a tela sem rolar. */
export async function button(id) {
  const trail = [];
  for (const line of (await shell(`dumpsys activity ${APP}/br.com.plantayraiz.espelho.MirrorActivity`)).split("\n")) {
    const view = line.match(/^( *)[\w.$]+\{\w+ (.)\S* \S+ (-?\d+),(-?\d+)-(-?\d+),(-?\d+)([^}]*)\}/);
    if (!view) continue;
    const [left, top, right, bottom] = view.slice(3, 7).map(Number);
    while (trail.length && trail.at(-1).depth >= view[1].length) trail.pop();
    const { x, y, seen } = trail.at(-1) ?? { x: 0, y: 0, seen: true };
    const here = { depth: view[1].length, x: x + left, y: y + top, seen: seen && view[2] === "V" };
    if (new RegExp(`:id/${id}\\b`).test(view[7])) return here.seen ? { x: here.x + (right - left) / 2, y: here.y + (bottom - top) / 2, bottom: here.y + bottom - top } : null;
    trail.push(here);
  }
  return null;
}

// A captura cria uma segunda tela, virtual, que também aparece na lista: a do aparelho é a 0.
export const displaySize = async () => (await shell("dumpsys window displays")).match(/mDisplayId=0\b[\s\S]*?cur=(\d+)x(\d+)/).slice(1).map(Number);

/** Do QR Code à transmissão, com o serviço ligado. `choice` é o botão tocado com o número na tela, e `start`, onde fica o "Iniciar" do Android. */
export async function connect(phone, { page, code }, choice, start) {
  await phone.readCode(code);
  await sleep(SWITCHING_MS);
  await finger(await waitFor("pergunta antes de conectar", () => button("principal")));
  await status(page, "Celular encontrado");
  await waitFor("as duas escolhas", () => button("outro"));
  const chosen = await button(choice);
  await phone.phoneShot(`um-toque-${choice}`);
  assert.ok(chosen.bottom < (await displaySize())[1], "o botão precisa aparecer sem rolar a tela");
  await finger(chosen);
  await waitFor("pergunta do Android", async () => await inFront() !== APP);
  await sleep(SWITCHING_MS);
  await finger(start);
  await status(page, "ao vivo");
}
