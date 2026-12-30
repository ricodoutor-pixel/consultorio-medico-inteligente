// O aplicativo Android de verdade diante da página de produção: lê o endereço do QR, pede a autorização ao Android, captura
// a tela real e a mostra no Chrome deste computador. Serve para emulador e para aparelho físico com depuração USB; o emulador
// não homologa o físico. O servidor é o de teste, neste computador. Preparo, em apps/espelho-android:
//   ./gradlew -PsupabaseUrl=http://127.0.0.1:8787 -PsupabaseKey=teste :app:assembleDebug :alvo:assembleDebug
//   MIRROR_TEST_TARGET=<alvo-debug.apk>, o aplicativo que cada teste pede e as variáveis de page.mjs e phone.mjs
import assert from "node:assert/strict";
import path from "node:path";
import { writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { COLORS, LOOPBACK, codeOf, mirror, openStage, picture, status, tell } from "./page.mjs";
import { SLOW, adb, find, keepSettings, photograph, shell, tap, turn } from "./phone.mjs";

const PORT = 8787;
const TARGET = "br.com.plantayraiz.espelho.alvo";
/** Durante a animação de troca de aplicativo, o Android descarta os toques: ainda não há janela para recebê-los. */
export const SWITCHING_MS = 1_200 * SLOW;
const SHOTS = process.env.MIRROR_TEST_SHOTS;

/** `brisa` liga a Enfª Brisa, com o Gemini de mentira (page.mjs). */
export async function openPhone({ app, apk, brisa = false }) {
  assert.ok(apk && process.env.MIRROR_TEST_TARGET, "faltam os APKs de teste: veja o começo de android.mjs");
  const stage = await openStage({ port: PORT, brisa, flags: process.env.MIRROR_TEST_TURN_URLS ? [LOOPBACK] : [] });
  const { local } = stage;
  const link = () => adb("reverse", `tcp:${PORT}`, `tcp:${PORT}`);
  // O adb só fecha a porta: a conexão que o celular já tinha aberta com o servidor precisa cair também.
  const unlink = async () => { await adb("reverse", "--remove", `tcp:${PORT}`); local.drop(); };
  let restore = async () => {}, api;
  async function close() {
    await restore();
    await adb("shell", "am", "force-stop", app).catch(() => {});
    await unlink().catch(() => {});
    await stage.close();
  }
  try {
    restore = await keepSettings();
    await link();
    await adb("uninstall", app).catch(() => {});
    await adb("install", "-r", apk);
    await adb("install", "-r", process.env.MIRROR_TEST_TARGET);
    await turn(0);
    api = Number(await shell("getprop ro.build.version.sdk"));
    console.log(`Android ${await shell("getprop ro.build.version.release")} (API ${api}), ${await shell("getprop ro.product.model")}`);
  } catch (error) {
    await close();
    throw error;
  }

  /** Espera a página mostrar as quatro cores do aplicativo-alvo no lugar certo, com a tela em pé ou deitada. */
  async function showsTarget(page, vertical) {
    let last;
    for (const limit = Date.now() + 12_000 * SLOW; Date.now() < limit; await sleep(200)) {
      last = await picture(page);
      if (last.vertical === vertical && String(last.colors) === String(COLORS)) break;
    }
    assert.deepEqual([last.square, last.fit, last.vertical, last.colors], [true, "contain", vertical, COLORS]);
    await showsThePhone(page, vertical ? "aplicativo-alvo em pé" : "aplicativo-alvo deitado");
  }
  /** Abre do zero o aplicativo-alvo: com botões, com um campo de senha à vista também, só com campos de texto ou como uma conversa. */
  async function openTarget({ password = false, text = false, chat = false, hang = false } = {}) {
    await shell(`am start -S -W -n ${TARGET}/.TargetActivity --ez senha ${password} --ez texto ${text} --ez conversa ${chat} --ez trava ${hang}`);
    await sleep(SWITCHING_MS);
  }
  /** Do Android 15 em diante, o próprio sistema esconde de quem está longe a janela com campo de senha. */
  async function hidesPassword(page) {
    if (api < 35) return;
    let colors;
    for (const limit = Date.now() + 12_000 * SLOW; Date.now() < limit; await sleep(200)) {
      ({ colors } = await picture(page));
      if (colors.every(color => color === "preto")) return console.log("  tela com campo de senha: preta no computador");
    }
    assert.fail(`a tela com campo de senha apareceu no computador: ${colors}`);
  }
  /** O mesmo que tocar no endereço do QR Code com o aplicativo já instalado. O Android 8 não diz que abriu quando a tela já existia. */
  const readCode = code => shell(`timeout ${6 * SLOW} am start -W -a android.intent.action.VIEW -d 'plantayraizespelho://parear?s=${code}' ${app}; true`);
  const capturing = async () => /TYPE_SCREEN_CAPTURE/.test(await shell("dumpsys media_projection"));
  const inForeground = async () => /isForeground=true/.test(await shell(`dumpsys activity services ${app}`));
  const phoneShot = async name => { if (SHOTS) writeFileSync(path.join(SHOTS, `${name}.png`), await photograph()); };

  async function stopped() {
    for (let i = 0; i < 20 && (await capturing() || await inForeground()); i++) await sleep(250);
    assert.equal(await capturing(), false, "o Android não pode ter captura ativa");
    assert.equal(await inForeground(), false, "o serviço precisa ter saído do primeiro plano");
  }

  /** Para depois de cada cenário: o que falhou conta o que a página dizia e não deixa nada aberto no caminho do seguinte. */
  async function tidy(t) {
    if (t.passed) return;
    await tell(stage.pages(), t.name);
    await Promise.all(stage.pages().map(page => page.context().close().catch(() => {})));
    await shell(`am force-stop ${app}; cmd statusbar collapse; input keyevent BACK; input keyevent HOME`);
    await sleep(SWITCHING_MS);
  }

  async function waitingPage(prepare = async () => {}) {
    const account = await local.account({ doctor: true });
    const page = await stage.open({}, account);
    await prepare(page, account);
    await page.goto(`${stage.origin}/espelhamento`);
    return { account, page, code: codeOf(await stage.readQr(page)) };
  }

  /** Do QR Code até o pedido de captura, com os toques que a pessoa daria. */
  async function askCapture({ page, code }, { notifications = true } = {}) {
    await readCode(code);
    // O aplicativo com comandos, sem o serviço ligado, explica antes a chave que falta. Pergunta uma vez só.
    if ((await find(/^Continuar( sem o mouse)?$/)).text !== "Continuar") await tap("Continuar sem o mouse");
    await tap("Continuar");
    await status(page, "Celular encontrado");
    const number = await find(`${app}:id/numero`);
    assert.ok(await mirror(page).getByText(number.text, { exact: true }).isVisible(), `o número ${number.text} precisa estar também no computador`);
    assert.equal(await capturing(), false, "nada é capturado antes da autorização");
    await tap(/^(O número é igual: transmitir|É igual\. Sim, aceito tudo)$/, { scroll: true });
    const answer = `:id/permission_${notifications ? "allow" : "deny"}_button`;
    const asked = await find(node => node.id === "android:id/button1" || node.id.endsWith(answer));
    if (asked.id !== "android:id/button1") await shell(`input tap ${asked.x} ${asked.y}`);
  }

  async function live(prepare) {
    const computer = await waitingPage(prepare);
    await askCapture(computer);
    await tap("android:id/button1");
    await status(computer.page, "ao vivo");
    return computer;
  }

  /** Diferença média, de 0 a 255, entre o quadro que a página mostra e a foto que o próprio Android tira da tela. */
  async function difference(page) {
    const [photo, frame] = await Promise.all([photograph(), page.evaluate(() => {
      const video = document.querySelector("video");
      const canvas = document.createElement("canvas");
      [canvas.width, canvas.height] = [video.videoWidth, video.videoHeight];
      canvas.getContext("2d").drawImage(video, 0, 0);
      return canvas.toDataURL("image/png").split(",")[1];
    })]);
    const judge = await stage.blank.newPage();
    const result = await judge.evaluate(async images => {
      const [a, b] = await Promise.all(images.map(async data => {
        const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
        const canvas = new OffscreenCanvas(60, 60);
        const paint = canvas.getContext("2d");
        paint.imageSmoothingQuality = "high";
        paint.drawImage(image, 0, 0, 60, 60);
        return { vertical: image.height > image.width, pixels: paint.getImageData(0, 0, 60, 60).data };
      }));
      if (a.vertical !== b.vertical) return 255;
      return a.pixels.reduce((sum, value, i) => sum + Math.abs(value - b.pixels[i]), 0) / a.pixels.length;
    }, [photo.toString("base64"), frame]);
    await judge.close();
    return result;
  }

  async function showsThePhone(page, what) {
    let last = 255;
    for (const limit = Date.now() + 12_000 * SLOW; Date.now() < limit; await sleep(300)) {
      last = await difference(page);
      if (last < 8) return console.log(`  ${what}: diferença média ${last.toFixed(1)} de 255`);
    }
    assert.fail(`${what}: a página não mostra a tela do celular (diferença ${last.toFixed(1)})`);
  }

  const lastReason = async ({ account }) => (await local.db.pool.query("SELECT end_reason FROM public.phone_mirror_sessions WHERE owner_id = $1 ORDER BY created_at DESC LIMIT 1", [account.who.sub])).rows[0].end_reason;

  /** Textos do aplicativo-alvo e onde estão na tela. */
  const target = async () => [...(await shell(`dumpsys activity ${TARGET}`)).matchAll(/alvo\|(.*)\|(.*)\|(\d+)\|(\d+)/g)]
    .map(([, hint, text, x, y]) => ({ hint, text, x: Number(x), y: Number(y) }));

  return {
    api, stage, local, link, unlink, openTarget, hidesPassword, readCode, capturing, inForeground, phoneShot, stopped, waitingPage, askCapture, live, showsThePhone, showsTarget, lastReason, target, tidy, close,
  };
}
