// O leitor de QR Code do aplicativo, com a câmera do Android. Como preparar: android.mjs.
//   MIRROR_TEST_APK=<app-espelho-debug.apk> ANDROID_HOME=<sdk> node --test android-scan.test.mjs
// Só em emulador, ligado com "-camera-back virtualscene": o QR Code fica num cartaz da sala virtual, e a câmera anda até
// ele. Num aparelho físico é a pessoa que aponta a câmera.
import { after, afterEach, before, test } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { mkdtempSync, rmSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import QRCode from "qrcode";
import { mirror, status } from "./page.mjs";
import { openPhone } from "./android.mjs";
import { adb, find, shell, tap } from "./phone.mjs";

const APP = "br.com.plantayraiz.espelho.debug";
const CAMERA = "android.permission.CAMERA";
const posters = mkdtempSync(path.join(os.tmpdir(), "espelho-qr-"));
let shown = 0;

async function emulator(...command) {
  const answer = await adb("emu", ...command);
  assert.match(answer, /^OK/m, `o emulador recusou "${command.join(" ")}": ${answer}`);
}
/** O mesmo desenho de QR Code da página, na parede da sala virtual. O emulador não relê um arquivo de mesmo nome. */
async function showToCamera(text) {
  const poster = path.join(posters, `${++shown}.png`);
  await QRCode.toFile(poster, text, { width: 1024, margin: 2, errorCorrectionLevel: "M" });
  await emulator("virtualscene-image", "wall", poster.replaceAll("\\", "/"));
}
const OTHER = "https://plantayraiz.com.br/download?origem=qrcode&instalar=1";
const AWAKE = /SCREEN_DIM_WAKE_LOCK\s+'espelho:tela-acesa'/;
/** O endereço oficial: o da página de teste, no próprio computador, o aplicativo recusa. */
const official = code => `https://plantayraiz.com.br/espelhamento/celular#s=${code}`;
const openApp = () => shell(`am start -S -W -n ${APP}/br.com.plantayraiz.espelho.MainActivity`);
const openScanner = () => shell(`am start -W -a android.intent.action.VIEW -d plantayraizespelho://escanear ${APP}`);
const answer = which => tap(node => node.id.endsWith(`:id/permission_${which}_button`));
const allowCamera = () => answer(phone.api >= 30 ? "allow_foreground_only" : "allow");
/** Como recém-instalado: sem a câmera e sem recusa anterior. O Android 8 não guarda essa recusa em separado. */
const forgetCamera = () => shell(`pm revoke ${APP} ${CAMERA}; pm clear-permission-flags ${APP} ${CAMERA} user-set user-fixed >/dev/null 2>&1 || true`);

/** A sala mostra o cartaz do teste anterior até a câmera abrir de novo: na segunda vez, já é o novo. */
async function forgetOldPoster() {
  await showToCamera(OTHER);
  await shell(`pm grant ${APP} ${CAMERA}`);
  await openScanner();
  await sleep(4_000);
  await openScanner();
  await find(/^Este QR Code não é do espelhamento/, { timeout: 40_000 });
  await shell(`am force-stop ${APP}`);
  await forgetCamera();
}

let phone;
before(async () => {
  assert.ok(process.env.ANDROID_HOME, "falta ANDROID_HOME, a pasta do SDK: veja o começo deste arquivo");
  phone = await openPhone({ app: APP, apk: process.env.MIRROR_TEST_APK });
  await emulator("automation", "play", path.join(process.env.ANDROID_HOME, "emulator/resources/macros/Walk_to_image_room").replaceAll("\\", "/"));
  await forgetOldPoster();
});
afterEach(t => phone?.tidy(t));
after(async () => {
  await adb("emu", "virtualscene-image", "wall").catch(() => {});
  rmSync(posters, { recursive: true, force: true });
  await phone?.close();
});

test("abrir o aplicativo → Escanear QR Code → permitir a câmera → número igual → tela real no computador", async () => {
  await openApp();
  await find("Abrir a plataforma");
  await phone.phoneShot("app-1-entrada");
  await tap("Escanear QR Code");
  await allowCamera();
  if (phone.api >= 33) await answer("allow");
  await find(/^Este QR Code não é do espelhamento/, { timeout: 40_000 });
  await phone.phoneShot("app-2-outro-qr");

  const { page, code } = await phone.waitingPage();
  await showToCamera(official(code));
  await status(page, "Celular encontrado", 40_000);
  const number = await find(`${APP}:id/numero`);
  assert.ok(await mirror(page).getByText(number.text, { exact: true }).isVisible(), "o mesmo número nos dois lados");
  assert.equal(await phone.capturing(), false, "nada é capturado antes da autorização");
  assert.match(await shell("dumpsys media.camera"), /Active Camera Clients:\s*\[\]/, "a câmera já foi desligada");
  await phone.phoneShot("app-3-numero");
  await tap("O número é igual: transmitir", { scroll: true });
  // As notificações já foram autorizadas junto com a câmera: falta só a janela do próprio Android.
  await tap("android:id/button1");
  await status(page, "ao vivo");
  await phone.openTarget();
  await phone.showsTarget(page, true);
  assert.match(await shell("dumpsys power"), AWAKE, "a tela não pode apagar sozinha no meio da transmissão");

  // Durante a transmissão, a entrada do aplicativo leva a ela, e não ao leitor.
  await shell(`am start -W -n ${APP}/br.com.plantayraiz.espelho.MainActivity`);
  await tap("Transmitindo: ver ou encerrar");
  await tap("Encerrar", { scroll: true });
  await find(/^Você encerrou neste celular\./);
  await phone.stopped();
  assert.doesNotMatch(await shell("dumpsys power"), AWAKE, "encerrada, a tela volta a apagar normalmente");
  await find("Escanear QR Code");
  await page.context().close();
});

test("sem permitir a câmera, o aplicativo explica e oferece o caminho; permitir depois funciona", async () => {
  await forgetOldPoster();
  await openApp();
  await tap("Escanear QR Code");
  await answer("deny");
  await find(/^Para ler o QR Code, o aplicativo precisa da câmera/);
  await phone.phoneShot("app-4-sem-camera");
  await tap("Permitir a câmera");
  await allowCamera();
  await find(/^Este QR Code não é do espelhamento/, { timeout: 40_000 }); // a câmera abriu e está lendo
  await tap("Cancelar");
  await find("Mostrar este celular no computador");
});

test("ler um QR Code com a plataforma aberta não a fecha", async () => {
  await openApp();
  await find("Abrir a plataforma");
  const { page, code } = await phone.waitingPage();
  await phone.readCode(code);
  await find("Conectar a um computador?");
  const tasks = await shell("dumpsys activity activities");
  assert.match(tasks, new RegExp(`Hist\\s+#0: ActivityRecord\\{\\S+ u0 ${APP}/br\\.com\\.plantayraiz\\.espelho\\.MainActivity`));
  assert.match(tasks, new RegExp(`Hist\\s+#0: ActivityRecord\\{\\S+ u0 ${APP}/br\\.com\\.plantayraiz\\.espelho\\.MirrorActivity`));
  await tap("Cancelar");
  await page.context().close();
});
