// A Enfª Brisa agindo no Android: a página de produção, o servidor dela com o Gemini de mentira e o aplicativo com comandos.
// Como preparar: android.mjs.
//   MIRROR_TEST_CONTROL_APK=<app-controle-debug.apk> node --test android-brisa.test.mjs
// Com o serviço ligado não se usa find(): veja android-service.mjs.
import { after, afterEach, before, test } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { SERVICE } from "./db.mjs";
import { COLORS, jpeg, shot } from "./page.mjs";
import { NIGHT, imagesOf, outcome, says, wants } from "./providers.mjs";
import { SWITCHING_MS, openPhone } from "./android.mjs";
import { APP, TARGET, connect, displaySize, inFront, noteServices, waitFor, withOurs, withoutOurs } from "./android-service.mjs";
import { SLOW, adb, find, shell } from "./phone.mjs";

let phone, start;
before(async () => {
  await noteServices();
  await withoutOurs();
  phone = await openPhone({ app: APP, apk: process.env.MIRROR_TEST_CONTROL_APK, brisa: true });
  // Onde fica o "Iniciar" do Android. A pessoa recusa, desta vez.
  const { page, ...computer } = await phone.waitingPage();
  await phone.askCapture({ page, ...computer });
  start = await find("android:id/button1");
  await shell("input keyevent BACK");
  await phone.stopped();
  await page.context().close();
});
afterEach(t => phone?.tidy(t));
after(async () => { await withoutOurs(); await phone?.close(); });

/** Médico com crédito, serviço ligado e um toque só no celular. */
async function begin() {
  await withOurs();
  const { page, code } = await phone.waitingPage((_, { who }) => phone.local.db.rpc(SERVICE, "brisa_credit_adjust", { p_user: who.sub, p_cents: 1_000, p_note: "teste" }));
  await connect(phone, { page, code }, "principal", start);
  const panel = page.getByRole("region", { name: "Enfª Brisa" });
  const box = panel.getByLabel("Pedido para a Brisa");
  await box.waitFor();
  return {
    page, panel, log: panel.getByRole("log"),
    /** Faz o pedido, com o roteiro do Gemini. Devolve a lista do que vai chegando a ele. */
    async ask(text, ...turns) {
      const asked = phone.stage.providers.script(text, ...turns);
      await box.fill(text);
      await panel.getByRole("button", { name: "Pedir à Brisa" }).click();
      return asked;
    },
    rest: () => panel.getByRole("button", { name: "Nova conversa" }).waitFor({ timeout: 40_000 }),
    async finish() {
      await page.getByRole("button", { name: "Encerrar transmissão" }).click();
      await phone.stopped();
      assert.deepEqual(page.errors, []);
      await page.context().close();
    },
  };
}
const spot = label => waitFor(`${label} na tela do alvo`, async () => (await phone.target()).find(({ hint, text }) => text === label || hint === label));
const written = async hint => (await phone.target()).find(node => node.hint === hint)?.text;
/** O ponto da tela na escala do Gemini, de 0 a 1000, e na da imagem, de 0 a 1. */
async function place({ x, y }, scale = 1) {
  const [width, height] = await displaySize();
  return [x / width * scale, y / height * scale];
}
const notices = () => shell("dumpsys notification --noredact");

test("um toque só aceita tudo, e ela abre pelo nome um aplicativo que demora, toca e escreve", async () => {
  await phone.openTarget();
  const [x, y] = (await place(await spot("Campo comum"), 1_000)).map(Math.round);
  await shell(`am force-stop ${TARGET}`);
  const { page, ask, rest, log, finish } = await begin();
  await waitFor("a tela inicial no lugar do aplicativo", async () => await inFront() !== APP);
  const asked = await ask("Escreva oi",
    wants(["open_app", { app_name: "alvo lento", intent: "Abrindo o alvo" }]),
    wants(["click", { x, y, intent: "Tocando no campo" }], ["type", { text: "Oi, Ana! 😀", intent: "Escrevendo" }]),
    says("Escrevi no campo."));
  await rest();
  await log.getByText("Escrevi no campo.").waitFor();
  assert.equal(await inFront(), TARGET);
  // O celular espera 6 segundos pela janela. Num emulador lento ela demora mais: a Brisa fica sabendo, olha a tela e segue.
  if (SLOW === 1) assert.deepEqual(outcome(asked[1]), { ok: true }, "o que o celular respondeu à abertura");
  assert.deepEqual([outcome(asked[2], 2), outcome(asked[2])], [{ ok: true }, { ok: true }], "o que o celular respondeu ao toque e à escrita");
  assert.equal(await written("Campo comum"), "Oi, Ana! 😀");
  const sees = async request => (await jpeg(phone.stage.blank, imagesOf(request).at(-1).data)).colors;
  assert.deepEqual(await sees(asked[1]), COLORS, "o que ela vê é a tela do celular");
  await shot(page, "brisa-android-1-escreveu");

  // Até o aplicativo mostrar a janela dele, não há o que conferir: a imagem espera.
  await shell(`am force-stop ${TARGET}; am start -n ${TARGET}/.SlowActivity --ei demora 3000`);
  const early = await ask("O que é isto?", says("Um formulário."));
  await rest();
  assert.deepEqual(await sees(early[0]), COLORS, "a imagem que saiu durante a abertura");
  await finish();
});

test("senha vai coberta, tela de configurações não vai, e mensagem grave toca o alarme do celular", async () => {
  const { page, panel, ask, rest, finish } = await begin();
  await phone.openTarget({ password: true });
  const [secret, plain] = [await place(await spot("Senha")), await place(await spot("Somar"))];
  const seen = await ask("O que é isto?", says("Um formulário."));
  await rest();
  const { colors } = await jpeg(phone.stage.blank, imagesOf(seen[0])[0].data, [secret, plain]);
  assert.equal(colors[0], "preto", "o campo de senha");
  // Do Android 15 em diante, o próprio sistema esconde de quem está longe a janela inteira.
  assert.equal(colors[1] === "preto", phone.api >= 35, `o resto da tela: ${colors[1]}`);

  await shell("am start -W -a android.settings.SETTINGS");
  await sleep(SWITCHING_MS);
  const asked = await ask("E agora?", says("Uma tela protegida."));
  await rest();
  assert.equal(imagesOf(asked[0]).length, 1, "só a imagem de antes");
  assert.match(JSON.stringify(asked[0].input.at(-1)), /protegida e a imagem não foi enviada/);

  await phone.openTarget();
  await ask("Veja o que chegou", wants(["pedir_ajuda", { motivo: "Ana diz que está com dor no peito.", urgente: true }]));
  const calling = page.getByRole("alert").filter({ hasText: "está chamando você" });
  await calling.waitFor();
  await waitFor("o alarme no celular", async () => /A Enfª Brisa está chamando você/.test(await notices()));
  await phone.phoneShot("brisa-android-2-alarme");
  await calling.getByRole("button", { name: "Já vi, parar o som" }).click();
  await waitFor("o alarme calado", async () => !/A Enfª Brisa está chamando você/.test(await notices()));
  await panel.getByRole("button", { name: "Parar" }).click();
  await finish();
});

test("modo noite: o aviso do celular diz, ela trabalha sozinha e solta quando a pessoa toca na tela", async t => {
  const { page, panel, log, finish } = await begin();
  await phone.openTarget();
  const [x, y] = (await place(await spot("Somar"), 1_000)).map(Math.round);
  const sums = async () => (await phone.target()).some(({ text }) => text === "Somas: 1");
  phone.stage.providers.script(NIGHT, wants(["click", { x, y, intent: "Somando" }]), async () => { await sleep(6_000); return says("Nada novo."); });
  const night = panel.getByRole("group", { name: "Modo noite" });
  await night.getByRole("button", { name: "Cuidar enquanto descanso" }).click();
  await night.getByRole("button", { name: "Começar o modo noite" }).click();
  await waitFor("o aviso do modo noite", async () => /Modo noite: a Enfª Brisa confere as mensagens/.test(await notices()));
  await waitFor("o toque dela", sums, undefined, 20_000);
  await sleep(1_000);
  assert.equal(await log.getByText("Você pegou o celular").count(), 0, "o toque dela não é o da pessoa");
  await phone.phoneShot("brisa-android-3-noite");
  if ((await shell("getprop ro.kernel.qemu")) !== "1" && !/emulator|sdk/.test(await shell("getprop ro.product.name"))) t.diagnostic("aparelho físico: o toque é da pessoa");
  else {
    // O adb faria um toque de mentira; o console do emulador mexe na tela dele, como um dedo.
    for (const pressed of [1, 0]) await adb("emu", "event", "mouse", "60", "500", "0", String(pressed));
    await log.getByText("Você pegou o celular, então parei.").waitFor();
  }
  await night.getByRole("button", { name: "Desligar o modo noite" }).click();
  await waitFor("o aviso de sempre", async () => /O computador vê e pode tocar na sua tela\./.test(await notices()));
  await shot(page, "brisa-android-4-fim");
  await finish();
});
