// Transmissão da tela real com o aplicativo que as pessoas instalam. Como preparar: android.mjs.
//   MIRROR_TEST_APK=<app-espelho-debug.apk> node --test android.test.mjs
// O cenário do TURN só roda com MIRROR_TEST_TURN_SECRET e MIRROR_TEST_TURN_URLS (vírgula entre os endereços; cada lado
// usa os que alcança). Num emulador com o coturn dentro dele: turn:127.0.0.1:3478?transport=tcp,turn:10.0.2.15:3478
import { after, afterEach, before, test } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { BRIDGE, mirror, onlyRelay, route, shot, status } from "./page.mjs";
import { openPhone } from "./android.mjs";
import { find, network, shell, tap, turn } from "./phone.mjs";

const APP = "br.com.plantayraiz.espelho.debug";

let phone, local;
before(async () => {
  phone = await openPhone({ app: APP, apk: process.env.MIRROR_TEST_APK });
  ({ local } = phone);
});
afterEach(t => phone?.tidy(t));
after(() => phone?.close());

test("QR Code → autorização do Android → tela real na janela quadrada → girar → encerrar pela notificação", async () => {
  const computer = await phone.waitingPage();
  const { page, code } = computer;
  // Na primeira visita, o aviso de cookies cobre o pé da janela.
  await page.getByRole("button", { name: "Aceitar" }).click();
  await page.getByRole("button", { name: "Aceitar" }).waitFor({ state: "detached" });
  await shot(page, "android-0-qr");
  await phone.askCapture(computer);
  assert.equal(await page.locator("video").count(), 0);
  await find("android:id/button1");
  await phone.phoneShot("android-1-autorizacao");
  await tap("android:id/button1");
  await status(page, "ao vivo");
  await page.waitForFunction(() => document.querySelector("video")?.videoWidth > 0);
  assert.ok(await phone.capturing() && await phone.inForeground());
  await phone.showsThePhone(page, "o próprio aplicativo");
  await shot(page, "android-2-aplicativo");

  await phone.openTarget();
  await phone.showsTarget(page, true);
  await shot(page, "android-3-em-pe");

  await turn(1);
  await phone.showsTarget(page, false);
  await shot(page, "android-4-deitada");
  await turn(0);
  await phone.showsTarget(page, true);
  await phone.openTarget({ password: true });
  await phone.hidesPassword(page);
  await phone.openTarget();

  await shell("cmd statusbar expand-notifications");
  await find("Sua tela está sendo vista no computador.");
  await phone.phoneShot("android-5-notificacao");
  await tap(/^encerrar$/i); // já à vista, sem abrir o aviso antes; há Android que escreve os botões em maiúsculas
  await mirror(page).getByText("A transmissão foi encerrada no celular").waitFor();
  assert.equal(await page.locator("video").count(), 0);
  await phone.stopped();
  await shell("cmd statusbar collapse");
  assert.equal(await phone.lastReason(computer), "phone_stopped");

  // O mesmo QR Code, lido de novo, não serve mais.
  await phone.readCode(code);
  await tap("Continuar");
  await find("QR Code sem validade");
  assert.equal(await phone.capturing(), false);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("recusar na janela do Android: nada é capturado e o computador é avisado", async () => {
  const computer = await phone.waitingPage();
  await phone.askCapture(computer);
  await tap(node => /^android:id\/button[23]$/.test(node.id)); // "Cancelar" muda de posição entre versões do Android
  await find(/^Você não autorizou\. Nada foi transmitido\./);
  await mirror(computer.page).getByText("A transmissão não foi autorizada no celular. Nada foi enviado.").waitFor();
  await phone.stopped();
  await computer.page.context().close();
});

test("encerrar no computador para a captura no celular; ler outro QR Code troca de computador", async () => {
  const first = await phone.live();
  const second = await phone.waitingPage();
  await phone.readCode(second.code);
  await find(/a transmissão atual é encerrada/);
  assert.equal(await phone.capturing(), true, "só ler o QR não muda nada");
  await tap("Continuar");
  await mirror(first.page).getByText("A transmissão foi encerrada no celular").waitFor();
  await status(second.page, "Celular encontrado");
  await phone.stopped();
  await tap("O número é igual: transmitir", { scroll: true });
  await tap("android:id/button1");
  await status(second.page, "ao vivo");
  assert.equal(await first.page.locator("video").count(), 0);

  await second.page.getByRole("button", { name: "Encerrar transmissão" }).click();
  await find(/^O computador encerrou a transmissão\./);
  await phone.stopped();
  await first.page.context().close();
  await second.page.context().close();
});

test("sair da conta no computador para a captura, e o celular mostra o motivo", async () => {
  const computer = await phone.live();
  await local.db.pool.query("DELETE FROM auth.sessions WHERE id = $1", [computer.account.who.login]);
  await find(/^A conta foi desconectada no computador\./);
  await phone.stopped();
  await computer.page.context().close();
});

test("negar as notificações não impede transmitir nem encerrar pelo aplicativo", async t => {
  if (phone.api < 33) return t.skip("o Android só pergunta da versão 13 em diante");
  const permission = "android.permission.POST_NOTIFICATIONS";
  await shell(`pm revoke ${APP} ${permission}; pm clear-permission-flags ${APP} ${permission} user-set user-fixed`);
  const computer = await phone.waitingPage();
  await phone.askCapture(computer, { notifications: false });
  await tap("android:id/button1");
  await status(computer.page, "ao vivo");
  await tap(`${APP}:id/encerrar`, { scroll: true });
  await mirror(computer.page).getByText("A transmissão foi encerrada no celular").waitFor();
  await phone.stopped();
  assert.equal(await phone.lastReason(computer), "phone_stopped");
  await computer.page.context().close();
});

test("apagar a tela do celular encerra a transmissão", async () => {
  const computer = await phone.live();
  await shell("input keyevent KEYCODE_SLEEP");
  await mirror(computer.page).getByText("Tela do celular bloqueada").waitFor();
  assert.equal(await phone.lastReason(computer), "capture_revoked");
  await phone.stopped();
  await shell("input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard");
  await computer.page.context().close();
});

test("a chave do Claude no celular é separada da transmissão e vale na hora", async () => {
  await local.db.pool.query("INSERT INTO vault.secrets_plain VALUES ('MIRROR_ASSIST_URL', $1)", [BRIDGE]);
  const computer = await phone.live();
  try {
    const panel = computer.page.getByRole("region", { name: "Orientação do Claude" });
    await panel.getByText("ligue no celular a opção").waitFor();
    const toggle = await find(`${APP}:id/claude`, { scroll: true });
    assert.equal(toggle.checked, false, "nasce desligada");
    await tap(`${APP}:id/claude`);
    await panel.getByRole("button", { name: "Escolher a imagem atual" }).waitFor();
    await phone.phoneShot("android-6-claude");
    await tap(`${APP}:id/claude`);
    await panel.getByText("ligue no celular a opção").waitFor();
  } finally {
    await local.db.pool.query("DELETE FROM vault.secrets_plain WHERE name = 'MIRROR_ASSIST_URL'");
  }
  await tap("Encerrar", { scroll: true });
  await find(/^Você encerrou neste celular\./);
  await phone.stopped();
  await computer.page.context().close();
});

const { MIRROR_TEST_TURN_SECRET: TURN_SECRET, MIRROR_TEST_TURN_URLS: TURN_URLS } = process.env;
test("sem caminho direto, a tela real chega só pelo TURN", { skip: !(TURN_SECRET && TURN_URLS) && "sem um coturn de teste" }, async () => {
  await local.db.pool.query("INSERT INTO vault.secrets_plain VALUES ('MIRROR_TURN_SECRET', $1), ('MIRROR_TURN_URLS', $2)", [TURN_SECRET, TURN_URLS]);
  try {
    const { page } = await phone.live(onlyRelay);
    // O celular pode falar direto com o endereço do retransmissor; a página, só recebe por ele.
    assert.equal((await route(page)).here, "relay");
    await phone.openTarget();
    await phone.showsTarget(page, true);
    await page.getByRole("button", { name: "Encerrar transmissão" }).click();
    await phone.stopped();
    await page.context().close();
  } finally {
    await local.db.pool.query("DELETE FROM vault.secrets_plain WHERE name LIKE 'MIRROR_TURN_%'");
  }
});

test("o Wi-Fi cai por 40 segundos e volta: a mesma transmissão continua, sem outro QR Code", async () => {
  const computer = await phone.live();
  const { page } = computer;
  await phone.openTarget();
  await phone.showsTarget(page, true);
  try {
    await network(false);
    await phone.unlink();
    await status(page, "Reconectando");
    await sleep(40_000);
    assert.ok(await phone.capturing(), "a captura continua autorizada");
  } finally {
    await network(true);
    await phone.link();
  }
  const back = Date.now();
  await status(page, "ao vivo", 60_000);
  console.log(`  de volta ${((Date.now() - back) / 1_000).toFixed(1)} s depois da rede`);
  await turn(1);
  await phone.showsTarget(page, false);
  await turn(0);
  await page.getByRole("button", { name: "Encerrar transmissão" }).click();
  await phone.stopped();
  await page.context().close();
});

test("sem rede por mais de 2 minutos, os dois lados encerram sozinhos: nada fica ativo em silêncio", async () => {
  const computer = await phone.live();
  try {
    await network(false);
    await phone.unlink();
    await status(computer.page, "Reconectando");
    await mirror(computer.page).getByRole("button", { name: "Gerar novo QR Code" }).waitFor({ timeout: 140_000 });
    assert.equal(await computer.page.locator("video").count(), 0);
    await find(/^A conexão caiu\./, { timeout: 30_000 });
    await phone.stopped();
  } finally {
    await network(true);
    await phone.link();
  }
  await computer.page.context().close();
});
