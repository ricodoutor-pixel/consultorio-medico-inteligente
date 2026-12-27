// Comandos do computador executados no Android, com a versão do aplicativo que se instala por cabo. Como preparar: android.mjs.
//   MIRROR_TEST_CONTROL_APK=<app-controle-debug.apk> node --test android-control.test.mjs
// O serviço é ligado por adb, no lugar dos toques da pessoa nas configurações do Android, e volta ao que era no fim.
// Com ele ligado não se usa find(): o `uiautomator` desliga os serviços de acessibilidade enquanto lê a tela.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { mirror, shot, status } from "./page.mjs";
import { SWITCHING_MS, openPhone } from "./android.mjs";
import { find, shell, turn } from "./phone.mjs";

const APP = "br.com.plantayraiz.espelho.controle.debug";
const SERVICE = `${APP}/br.com.plantayraiz.espelho.ControlService`;

let phone, servicesBefore;
const setServices = list => shell(list
  ? `settings put secure enabled_accessibility_services '${list}'; settings put secure accessibility_enabled 1`
  : "settings delete secure enabled_accessibility_services; settings put secure accessibility_enabled 0");
const withoutOurs = () => setServices(servicesBefore);

before(async () => {
  servicesBefore = (await shell("settings get secure enabled_accessibility_services")).split(":").filter(name => name && name !== "null" && name !== SERVICE).join(":");
  phone = await openPhone({ app: APP, apk: process.env.MIRROR_TEST_CONTROL_APK });
});
after(async () => { await withoutOurs(); await phone?.close(); });

async function until(what, check) {
  for (const limit = Date.now() + 8_000; Date.now() < limit; await sleep(150)) {
    const value = await check();
    if (value) return value;
  }
  const page = phone.stage.pages().at(-1);
  const said = await page?.getByRole("status").allInnerTexts();
  assert.fail(`não aconteceu: ${what}\na página diz: ${said?.join(" | ")}\nno alvo: ${(await phone.target()).map(({ hint, text }) => hint || text).join(" | ")}`);
}

/** O que o aplicativo-alvo mostra: "Somas: 2" vira 2. */
const count = async label => Number((await phone.target()).find(({ text }) => text.startsWith(`${label}: `))?.text.match(/\d+/)[0]);
const spot = label => until(`${label} na tela do alvo`, async () => (await phone.target()).find(({ hint, text }) => text === label || hint === label));
const written = async hint => (await phone.target()).find(node => node.hint === hint)?.text;

// A captura cria uma segunda tela, virtual, que também aparece na lista: a do aparelho é a 0.
const displaySize = async () => (await shell("dumpsys window displays")).match(/mDisplayId=0\b[\s\S]*?cur=(\d+)x(\d+)/).slice(1).map(Number);
/** Onde, na página, aparece um ponto da tela do celular. */
async function onPage(page, { x, y }) {
  const [width, height] = await displaySize();
  const box = await mirror(page).boundingBox();
  const video = await page.evaluate(() => { const { videoWidth, videoHeight } = document.querySelector("video"); return { width: videoWidth, height: videoHeight }; });
  const fit = (outer, inner) => Math.min(outer.width / inner.width, outer.height / inner.height);
  const captured = fit(video, { width, height }), shown = fit(box, video);
  return [box.x + box.width / 2 + (x - width / 2) * captured * shown, box.y + box.height / 2 + (y - height / 2) * captured * shown];
}
const click = async (page, at) => page.mouse.click(...await onPage(page, at));
/** A pergunta que o aplicativo põe sobre a tela, e onde o dedo responde. Nulo quando não há nenhuma. */
async function question() {
  const windows = (await shell("dumpsys window windows")).split(/^ {2}Window #/m)
    .filter(text => text.includes(`package=${APP} `) && /\bty=(2032|ACCESSIBILITY_OVERLAY)\b/.test(text));
  const frames = windows.map(text => text.match(/\bm?[fF]rame=\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]/).slice(1).map(Number));
  // A outra janela do serviço, a que segura a tela acesa, tem um ponto só.
  const frame = frames.find(([, top, , bottom]) => bottom - top > 1);
  if (!frame) return null;
  const [left, , right, bottom] = frame;
  const y = bottom - 45 * Number((await shell("wm density")).match(/\d+$/)[0]) / 160;
  return { no: { x: left + (right - left) / 4, y }, yes: { x: left + (right - left) * 3 / 4, y } };
}
const finger = ({ x, y }) => shell(`input tap ${Math.round(x)} ${Math.round(y)}`);
/** O Android mantém a tela acesa porque há uma janela pedindo. */
const heldAwake = async () => /SCREEN_BRIGHT_WAKE_LOCK\s+'WindowManager\b/.test(await shell("dumpsys power"));
const inFront = async () => (await shell("dumpsys activity activities")).match(/\b(?:topResumedActivity=|mResumedActivity: )ActivityRecord\{\S+ u0 ([\w.]+)\//)?.[1];
async function openApp() {
  await shell(`am start -W -n ${APP}/br.com.plantayraiz.espelho.MirrorActivity`);
  await sleep(SWITCHING_MS);
}

/** Transmissão no ar com as três autorizações, todas no celular: transmitir, o serviço no Android e a chave no aplicativo. */
async function commanding() {
  await withoutOurs();
  const computer = await phone.live();
  const { page } = computer;
  const panel = page.getByRole("region", { name: "Comandos no celular" });
  await status(page, "ligue “Permitir que o computador toque nesta tela”");
  // A opção fica abaixo da chave: procurá-la rola a tela, e a posição da chave só vale depois.
  const option = await find(`${APP}:id/comandos_dedo`, { scroll: true });
  const key = await find(`${APP}:id/comandos`);
  const pressPhoneSwitch = () => finger(key);
  assert.equal(key.checked, false, "nasce desligada");
  await pressPhoneSwitch();
  await sleep(1_500);
  assert.equal(await panel.count(), 0, "sem o serviço autorizado no Android, a chave não liga");

  await setServices([servicesBefore, SERVICE].filter(Boolean).join(":"));
  await until("serviço ligado", async () => /\bservices:\{[^}]*label=Planta y Raiz: comandos/.test(await shell("dumpsys accessibility")));
  assert.equal(await panel.count(), 0, "o serviço sozinho não autoriza comandos");
  await pressPhoneSwitch();
  await panel.getByRole("switch", { name: "Comandar pelo computador", checked: true }).waitFor();
  assert.match(await shell("dumpsys notification --noredact"), /O computador vê e pode tocar na sua tela\./);
  return { ...computer, panel, pressPhoneSwitch, option };
}

test("toque, deslize, texto e navegação acontecem no Android; o que é sensível, não", async () => {
  const { page, panel } = await commanding();
  // Operar daqui o próprio aplicativo seria o computador autorizando a si mesmo.
  await page.mouse.click(...await onPage(page, { x: 100, y: 300 }));
  await status(page, "só pode ser feito com o dedo");

  await phone.openTarget();
  await phone.showsTarget(page, true);
  await click(page, await spot("Somar"));
  await until("um toque, uma soma", async () => await count("Somas") === 1);
  await status(page, "Feito no celular");
  await shot(page, "controle-1-toque");
  assert.ok(await heldAwake(), "com outro aplicativo na frente, a tela não apaga");
  await click(page, await spot("Pagar agora"));
  await status(page, "só pode ser feito com o dedo");
  assert.equal(await count("Pagamentos"), 0);
  await click(page, { x: 60, y: 500 });
  await until("um toque no fundo", async () => await count("Toques no fundo") === 1);

  const [fromX, fromY] = await onPage(page, { x: 60, y: 500 });
  await page.mouse.move(fromX, fromY);
  await page.mouse.down();
  await page.mouse.move(fromX, fromY - 90, { steps: 6 });
  await page.mouse.up();
  await until("deslize para cima", async () => (await phone.target()).some(({ text }) => text === "Deslizes: 1 cima"));

  const write = async text => {
    await panel.getByLabel("Escrever no campo selecionado do celular").fill(text);
    await panel.getByRole("button", { name: "Escrever" }).click();
  };
  await click(page, await spot("Campo comum"));
  await status(page, "Feito no celular");
  await write("Olá, teste 1");
  await until("texto no campo", async () => await written("Campo comum") === "Olá, teste 1");
  await shot(page, "controle-2-texto");

  await phone.openTarget({ password: true });
  await click(page, await spot("Senha"));
  await status(page, "Feito no celular");
  await write("segredo");
  await status(page, "só pode ser feito com o dedo");
  assert.equal(await written("Senha"), "");

  await panel.getByRole("button", { name: "Início" }).click();
  await until("tela inicial", async () => !(await inFront()).startsWith("br.com.plantayraiz."));
  assert.deepEqual(page.errors, []);
  await page.getByRole("button", { name: "Encerrar transmissão" }).click();
  await phone.stopped();
  await until("depois do fim, a tela volta a apagar sozinha", async () => !await heldAwake());
  await page.context().close();
});

test("dois cliques abrem um aplicativo, sem tocar no que aparece dentro dele, e não desfazem o que o primeiro fez", async () => {
  // Onde está o ícone do alvo, na lista de aplicativos que sobe na tela inicial.
  const [width, height] = await displaySize();
  const [low, high] = [0.75, 0.2].map(part => ({ x: width / 2, y: height * part }));
  await withoutOurs();
  await shell("input keyevent HOME");
  await sleep(SWITCHING_MS);
  const home = await inFront();
  await shell(`input swipe ${low.x} ${low.y} ${high.x} ${high.y} 200`);
  const icon = await find("Alvo de teste");
  assert.equal(icon.app, home);

  const { page, panel } = await commanding();
  const twice = async at => page.mouse.dblclick(...await onPage(page, at));
  await phone.openTarget();
  await phone.showsTarget(page, true);
  await twice(await spot("Seguir"));
  await spot("Seguindo");
  await sleep(1_000);
  await spot("Seguindo");
  await twice(await spot("Somar"));
  await until("no mesmo botão, dois toques", async () => await count("Somas") === 2);

  await shell("am force-stop br.com.plantayraiz.espelho.alvo");
  await panel.getByRole("button", { name: "Início" }).click();
  await until("tela inicial", async () => await inFront() === home);
  await sleep(SWITCHING_MS);
  await page.mouse.move(...await onPage(page, low));
  await page.mouse.down();
  await page.mouse.move(...await onPage(page, high), { steps: 6 });
  await page.mouse.up();
  await sleep(SWITCHING_MS);
  await shot(page, "controle-5-aplicativos");
  await twice(icon);
  await until("aplicativo aberto", async () => await inFront() === "br.com.plantayraiz.espelho.alvo");
  await sleep(1_000);
  assert.deepEqual(await Promise.all(["Somas", "Pagamentos", "Envios", "Toques no fundo"].map(count)), [0, 0, 0, 0]);
  await spot("Seguir");
  await page.getByRole("button", { name: "Encerrar transmissão" }).click();
  await phone.stopped();
  await page.context().close();
});

test("enviar espera o dedo da pessoa no celular; se ela preferir, a confirmação é no computador", async () => {
  const { page, option } = await commanding();
  assert.equal(option.checked, true, "de fábrica, quem confirma é o dedo");
  await phone.openTarget();
  await phone.showsTarget(page, true);
  const send = async () => {
    await click(page, await spot("Enviar"));
    await status(page, "responda no celular se pode tocar em “Enviar”");
    return until("a pergunta na tela do celular", question);
  };

  const { yes } = await send();
  await sleep(500);
  await phone.phoneShot("controle-3-pergunta");
  await shot(page, "controle-3-dedo");
  await click(page, yes);
  await status(page, "só pode ser feito com o dedo");
  assert.ok(await question(), "a pergunta não é para o computador, e continua lá");
  assert.equal(await count("Envios"), 0);
  await finger(yes);
  await until("um envio, depois do dedo", async () => await count("Envios") === 1);
  assert.equal(await question(), null);

  await finger((await send()).no);
  await until("pergunta fechada com Não", async () => !await question());
  await send();
  await click(page, await spot("Somar"));
  await until("outro comando desiste da pergunta", async () => await count("Somas") === 1 && !await question());
  await send();
  await page.getByRole("button", { name: "Encerrar transmissão" }).click();
  await phone.stopped();
  await until("sem transmissão, sem pergunta", async () => !await question());
  assert.equal(await count("Envios"), 1);
  await page.context().close();

  // Sem a opção, a pergunta é na página: serve a quem está no computador, com o celular longe.
  const again = await commanding();
  await finger(again.option);
  await phone.openTarget();
  await phone.showsTarget(again.page, true);
  const dialog = again.page.getByRole("alertdialog", { name: "Confirmar o toque" });
  await click(again.page, await spot("Enviar"));
  await dialog.getByText("No celular, este botão é Enviar. Tocar nele?").waitFor();
  await shot(again.page, "controle-3-confirmar");
  assert.equal(await question(), null);
  assert.equal(await count("Envios"), 0, "nada é enviado antes da confirmação");
  await dialog.getByRole("button", { name: "Sim, tocar" }).click();
  await until("um envio, depois da confirmação", async () => await count("Envios") === 1);
  await openApp();
  await finger(again.option);
  await again.page.getByRole("button", { name: "Encerrar transmissão" }).click();
  await phone.stopped();
  await again.page.context().close();
});

test("segurar, rolar com a rodinha e escrever pelo teclado do computador", async () => {
  const { page } = await commanding();
  const shows = said => phone.target().then(nodes => nodes.some(({ text }) => text === said));
  await phone.openTarget();
  await phone.showsTarget(page, true);
  await page.mouse.move(...await onPage(page, await spot("Somar")));
  await page.mouse.down();
  await sleep(700);
  await page.mouse.up();
  await until("toque longo", () => shows("Somas: 1 segurando"));

  await page.mouse.move(...await onPage(page, { x: 60, y: 500 }));
  await page.mouse.wheel(0, 120);
  await until("rodinha para baixo", () => shows("Deslizes: 1 cima"));

  await click(page, await spot("Campo comum"));
  await sleep(SWITCHING_MS);
  await page.keyboard.type("Olá, 1ª consulta");
  await until("texto do teclado", async () => await written("Campo comum") === "Olá, 1ª consulta");
  await page.keyboard.press("Enter");
  await status(page, "só pode ser feito com o dedo"); // há um botão de pagar na tela, e Enter poderia acioná-lo

  await phone.openTarget({ text: true });
  await click(page, await spot("Conversa"));
  await sleep(SWITCHING_MS);
  await page.keyboard.type("linha 1");
  await page.keyboard.press("Enter");
  await page.keyboard.type("linha 23");
  await page.keyboard.press("Backspace");
  await until("duas linhas", async () => await written("Conversa") === "linha 1\\nlinha 2");
  await click(page, await spot("Busca"));
  await sleep(SWITCHING_MS);
  await page.keyboard.type("farmácia");
  await until("texto da busca", async () => await written("Busca") === "farmácia");
  await page.keyboard.press("Enter");
  // Antes do Android 11 não há Enter à distância: a página avisa, e resta tocar na tecla do teclado que aparece no celular.
  if (phone.api >= 30) await until("busca feita", async () => await count("Buscas") === 1);
  else await status(page, "não conseguiu executar");
  await shot(page, "controle-4-teclado");
  assert.deepEqual(page.errors, []);
  await page.getByRole("button", { name: "Encerrar transmissão" }).click();
  await phone.stopped();
  await page.context().close();
});

test("girar mantém o ponto certo; desligar a chave, retirar o serviço ou encerrar acaba com os comandos", async () => {
  const { page, panel, pressPhoneSwitch } = await commanding();
  await phone.openTarget();
  await turn(1);
  await phone.showsTarget(page, false);
  await sleep(1_000);
  const sums = await count("Somas");
  await click(page, await spot("Somar"));
  await until("toque com a tela deitada", async () => await count("Somas") === sums + 1);
  await turn(0);
  await page.waitForFunction(() => { const video = document.querySelector("video"); return video.videoWidth < video.videoHeight; });

  // Chave desligada no celular: o painel e a mira somem do computador, e o mesmo clique já não faz nada.
  await openApp();
  await pressPhoneSwitch();
  await panel.waitFor({ state: "detached" });
  await phone.openTarget();
  await phone.showsTarget(page, true);
  const before = await count("Somas");
  await click(page, await spot("Somar"));
  await sleep(1_500);
  assert.equal(await count("Somas"), before);
  await status(page, "ao vivo");

  // Ligada de novo, volta a valer; retirar o serviço nas configurações acaba com tudo.
  await openApp();
  await pressPhoneSwitch();
  await panel.getByRole("switch", { checked: true }).waitFor();
  await phone.openTarget();
  await withoutOurs();
  await panel.waitFor({ state: "detached" });
  await status(page, "ao vivo");

  // O Android recria a tela do aplicativo (aqui, com letra maior) a partir de quando a chave estava ligada: ela não pode voltar sozinha.
  await shell("settings put system font_scale 1.15");
  await openApp();
  await sleep(1_000);
  assert.equal(await panel.count(), 0);

  await page.getByRole("button", { name: "Encerrar transmissão" }).click();
  await phone.stopped();
  await page.context().close();
});
