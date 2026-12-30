// Comandos do computador executados no Android, com a versão do aplicativo que se instala por cabo. Como preparar: android.mjs.
//   MIRROR_TEST_CONTROL_APK=<app-controle-debug.apk> node --test android-control.test.mjs
// Com o serviço ligado não se usa find(): veja android-service.mjs.
import { after, afterEach, before, test } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { confirm, mirror, shot, status } from "./page.mjs";
import { SWITCHING_MS, openPhone } from "./android.mjs";
import { APP, SERVICE, TARGET, connect, displaySize, finger, inFront, inFrontOf, noteServices, waitFor, withOurs, withoutOurs } from "./android-service.mjs";
import { SLOW, find, shell, tap, turn } from "./phone.mjs";

let phone;
before(async () => {
  await noteServices();
  phone = await openPhone({ app: APP, apk: process.env.MIRROR_TEST_CONTROL_APK });
});
afterEach(t => phone?.tidy(t));
after(async () => { await withoutOurs(); await phone?.close(); });

const until = (what, check) => waitFor(what, check, async () => {
  const said = await phone.stage.pages().at(-1)?.getByRole("status").allInnerTexts();
  return `\na página diz: ${said?.join(" | ")}\nno alvo: ${(await phone.target()).map(({ hint, text }) => hint || text).join(" | ")}`;
});

/** O que o aplicativo-alvo mostra: "Somas: 2" vira 2. */
const count = async label => Number((await phone.target()).find(({ text }) => text.startsWith(`${label}: `))?.text.match(/\d+/)[0]);
const spot = label => until(`${label} na tela do alvo`, async () => (await phone.target()).find(({ hint, text }) => text === label || hint === label));
const written = async hint => (await phone.target()).find(node => node.hint === hint)?.text;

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
async function drag(page, from, to) {
  await page.mouse.move(...await onPage(page, from));
  await page.mouse.down();
  await page.mouse.move(...await onPage(page, to), { steps: 6 });
  await page.mouse.up();
}
/** Escreve pela caixa do painel. */
async function write(panel, text, how = "Acrescentar") {
  await panel.getByRole("radio", { name: how }).click();
  await panel.getByLabel("Escrever no campo selecionado do celular").fill(text);
  await panel.getByRole("button", { name: "Escrever", exact: true }).click();
}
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
/** O Android mantém a tela acesa porque há uma janela pedindo. */
const heldAwake = async () => /SCREEN_BRIGHT_WAKE_LOCK\s+'WindowManager\b/.test(await shell("dumpsys power"));
/** A barra de avisos está aberta? */
const notificationsOpen = async () => /mCurrentFocus=.*\b(NotificationShade|StatusBar)\b/.test(await shell("dumpsys window"));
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

  await withOurs();
  assert.equal(await panel.count(), 0, "o serviço sozinho não autoriza comandos");
  await pressPhoneSwitch();
  await panel.getByRole("switch", { name: "Comandar pelo computador", checked: true }).waitFor();
  assert.match(await shell("dumpsys notification --noredact"), /O computador vê e pode tocar na sua tela\./);
  return { ...computer, panel, pressPhoneSwitch, option };
}

test("toque, deslize, texto e navegação acontecem no Android; o que é sensível, não", async () => {
  const { page, panel } = await commanding();
  // Operar daqui o próprio aplicativo seria o computador autorizando a si mesmo.
  await click(page, { x: 100, y: 300 });
  await status(page, "Faça no celular");

  await phone.openTarget();
  await phone.showsTarget(page, true);
  await click(page, await spot("Somar"));
  await until("um toque, uma soma", async () => await count("Somas") === 1);
  await status(page, "Feito no celular");
  await shot(page, "controle-1-toque");
  assert.ok(await heldAwake(), "com outro aplicativo na frente, a tela não apaga");
  await click(page, await spot("Pagar agora"));
  await status(page, "Faça no celular");
  assert.equal(await count("Pagamentos"), 0);
  await click(page, { x: 60, y: 500 });
  await until("um toque no fundo", async () => await count("Toques no fundo") === 1);

  const [fromX, fromY] = await onPage(page, { x: 60, y: 500 });
  await page.mouse.move(fromX, fromY);
  await page.mouse.down();
  await page.mouse.move(fromX, fromY - 90, { steps: 6 });
  await page.mouse.up();
  await until("deslize para cima", async () => (await phone.target()).some(({ text }) => text === "Deslizes: 1 cima"));

  await click(page, await spot("Campo comum"));
  await status(page, "Feito no celular");
  await write(panel, "Olá, teste 1");
  await until("texto no campo", async () => await written("Campo comum") === "Olá, teste 1");
  await panel.getByRole("button", { name: "Nova linha" }).click();
  await status(page, "só tem uma linha");
  await shot(page, "controle-2-texto");

  await phone.openTarget({ password: true });
  await click(page, await spot("Senha"));
  await status(page, "Feito no celular");
  const field = panel.getByRole("group", { name: "Campo selecionado no celular" });
  await field.getByText("••••", { exact: true }).waitFor();
  await write(panel, "segredo");
  await status(page, "Faça no celular");
  assert.equal(await written("Senha"), "");
  // O que a pessoa digita nele, no celular, também não chega à página.
  await shell("input text abc");
  await until("senha digitada no celular", async () => (await written("Senha")).length === 3);
  await sleep(2_000);
  assert.match(await field.innerText(), /Senha\s+••••$/);

  // Um aplicativo travado não segura o resto: o toque nele envelhece e não acontece depois, e sair dele é na hora.
  await phone.openTarget({ hang: true });
  // Ele trava por 4,5 segundos: os lugares se calculam antes, que perguntar ao Android pode levar mais do que isso.
  const [add, hang] = [await onPage(page, await spot("Somar")), await onPage(page, await spot("Travar"))];
  await page.mouse.click(...hang);
  await sleep(1_500);
  await page.mouse.click(...add);
  await status(page, "demorou demais");
  assert.equal(await count("Somas"), 0);
  await page.mouse.click(...hang);
  await sleep(1_500);
  const since = Date.now();
  await panel.getByRole("button", { name: "Início" }).click();
  await until("tela inicial", async () => !(await inFront()).startsWith("br.com.plantayraiz."));
  console.log(`  Início, com o aplicativo travado: ${Date.now() - since} ms`);
  if (SLOW === 1) assert.ok(Date.now() - since < 3_000, "a tela inicial esperou o aplicativo voltar a responder");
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
  let home, icon;
  for (let tries = 1; !icon; tries++) {
    await shell("input keyevent HOME");
    await sleep(SWITCHING_MS);
    home = await inFront();
    await shell(`input swipe ${low.x} ${low.y} ${high.x} ${high.y} ${150 * tries}`);
    // Num emulador lento, o deslize pode se perder ou virar um toque demorado, que abre o menu da tela inicial no lugar da lista.
    icon = await find("Alvo de teste", { timeout: 5_000 }).catch(error => { if (tries === 6) throw error; });
  }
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

  await shell(`am force-stop ${TARGET}`);
  await panel.getByRole("button", { name: "Início" }).click();
  await until("tela inicial", async () => await inFront() === home);
  await sleep(SWITCHING_MS);
  await drag(page, low, high);
  await sleep(SWITCHING_MS);
  await shot(page, "controle-5-aplicativos");
  await twice(icon);
  await until("aplicativo aberto", async () => await inFront() === TARGET);
  await sleep(1_000);
  assert.deepEqual(await Promise.all(["Somas", "Pagamentos", "Envios", "Toques no fundo"].map(count)), [0, 0, 0, 0]);
  await spot("Seguir");

  // Enquanto um aplicativo demora a abrir, não há o que conferir: o clique não acontece nem é chamado de protegido.
  const add = await spot("Somar");
  const early = await onPage(page, add);
  await shell(`am force-stop ${TARGET}; am start -n ${TARGET}/.SlowActivity --ei demora ${3_000 * SLOW}`);
  await sleep(SWITCHING_MS);
  await page.mouse.click(...early);
  await status(page, "demorou demais");
  await until("aplicativo lento aberto", async () => await inFront() === TARGET && await count("Somas") === 0);
  await sleep(SWITCHING_MS);
  await click(page, add);
  await until("depois de aberto, o clique vale", async () => await count("Somas") === 1);
  await page.getByRole("button", { name: "Encerrar transmissão" }).click();
  await phone.stopped();
  await page.context().close();
});

test("se a pessoa preferir, quem confirma é o dedo dela, no celular", async () => {
  const { page, option } = await commanding();
  assert.equal(option.checked, false, "de fábrica, a confirmação é no computador");
  await finger(option);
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
  await status(page, "Faça no celular");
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

  // A escolha fica guardada; desfeita, a pergunta volta a ser na página.
  const again = await commanding();
  assert.equal(again.option.checked, true);
  await finger(again.option);
  await phone.openTarget();
  await phone.showsTarget(again.page, true);
  await click(again.page, await spot("Enviar"));
  const dialog = again.page.getByRole("alertdialog", { name: "Tocar em “Enviar”?" });
  await dialog.getByText("Não há texto escrito.").waitFor();
  assert.equal(await question(), null);
  assert.equal(await count("Envios"), 0, "nada é enviado antes da confirmação");
  await confirm(dialog.getByRole("button", { name: "Sim, tocar" }));
  await until("um envio, depois da confirmação", async () => await count("Envios") === 1);
  await again.page.getByRole("button", { name: "Encerrar transmissão" }).click();
  await phone.stopped();
  await again.page.context().close();
});

test("conversa: a dica não entra no texto, o texto se edita daqui, e cada envio espera uma confirmação", async () => {
  const { page, panel } = await commanding();
  await phone.openTarget({ chat: true });
  await phone.showsThePhone(page, "conversa");
  const field = panel.getByRole("group", { name: "Campo selecionado no celular" });
  /** O campo do celular e a cópia que a página mostra dele. */
  const reads = async text => {
    await until(`campo com “${text}”`, async () => await written("Mensagem") === text.replace(/\n/g, "\\n"));
    await until(`página com “${text}”`, async () => (await field.locator("p").last().innerText()).trimEnd() === (text.trimEnd() || "Vazio"));
  };
  const edit = async (name, text) => {
    await panel.getByRole("button", { name }).click();
    await reads(text);
  };
  await click(page, await spot("Mensagem"));
  await sleep(SWITCHING_MS);
  await reads("");
  await write(panel, "Olá");
  await reads("Olá");
  await write(panel, " 😀 ação");
  await reads("Olá 😀 ação");
  await edit("Apagar última letra", "Olá 😀 açã");
  await edit("Apagar última palavra", "Olá 😀 ");
  await edit("Apagar última letra", "Olá 😀");
  await edit("Apagar última letra", "Olá ");
  await edit("Nova linha", "Olá \n");
  await edit("Limpar campo", "");
  await write(panel, "Olá de novo");
  await reads("Olá de novo");
  await shot(page, "controle-6-editar");
  const contacts = Array.from({ length: 100 }, (_, i) => `Pessoa de Teste ${i + 1}: (11) 90000-${String(i).padStart(4, "0")}`).join("\n");
  const from = Date.now();
  await write(panel, contacts, "Substituir");
  await until("lista de 100 contatos inteira no campo", async () => await written("Mensagem") === contacts.replace(/\n/g, "\\n"));
  console.log(`  ${contacts.length} letras escritas em ${((Date.now() - from) / 1_000).toFixed(1)} s`);
  await write(panel, "Bom dia!\nTudo bem?", "Substituir");
  await reads("Bom dia!\nTudo bem?");

  const dialog = page.getByRole("alertdialog", { name: "Enviar esta mensagem para Maria de Teste?" });
  const ask = async text => {
    await click(page, await spot("Enviar"));
    await dialog.getByText(text, { exact: true }).waitFor();
  };
  await ask("Bom dia! Tudo bem?");
  await shot(page, "controle-6-enviar");
  await dialog.getByText("Alvo de teste", { exact: true }).waitFor();
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await dialog.waitFor({ state: "detached" });
  await sleep(1_000);
  assert.equal(await count("Enviadas"), 0, "cancelar não envia");
  // A pessoa mexe no texto, no celular, com a pergunta aberta: aquela resposta já não vale para o texto novo.
  await ask("Bom dia! Tudo bem?");
  await shell("input text X");
  await until("texto mudado no celular", async () => (await written("Mensagem")).endsWith("X"));
  await confirm(dialog.getByRole("button", { name: "Enviar" }));
  await dialog.getByText("Bom dia! Tudo bem?X", { exact: true }).waitFor();
  assert.equal(await count("Enviadas"), 0, "nada é enviado sem que se leia o texto certo");
  await confirm(dialog.getByRole("button", { name: "Enviar" }));
  await until("uma confirmação, uma mensagem", async () => await count("Enviadas") === 1);
  await spot("Bom dia!\\nTudo bem?X");
  await reads("");
  await write(panel, "Outra");
  await reads("Outra");
  await ask("Outra");
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  assert.equal(await count("Enviadas"), 1, "a confirmação de uma não serve para a seguinte");

  await click(page, await spot("Ligação de voz"));
  const call = page.getByRole("alertdialog", { name: "Tocar em “Ligação de voz”?" });
  await call.getByText("Maria de Teste", { exact: true }).waitFor();
  assert.equal(await count("Ligações"), 0);
  await confirm(call.getByRole("button", { name: "Sim, tocar" }));
  await until("uma ligação, depois da confirmação", async () => await count("Ligações") === 1);

  await panel.getByText("Registro do que você confirmou").click();
  const lines = await panel.getByRole("list", { name: "Registro" }).getByRole("listitem").allInnerTexts();
  assert.deepEqual(lines.map(line => line.split(" · ").slice(1).join(" · ")), ["ligação · confirmado", "mensagem · cancelado", "mensagem · enviado", "mensagem · cancelado"].map(line => `Alvo de teste · ${line}`));
  assert.deepEqual(page.errors, []);
  await page.getByRole("button", { name: "Encerrar transmissão" }).click();
  await phone.stopped();
  await page.context().close();
});

test("lista longa com a rodinha e arrastando; toque longo, duplo toque, avisos, recentes e bloqueio da tela", async () => {
  const { page, panel } = await commanding();
  await phone.openTarget({ chat: true });
  await phone.showsThePhone(page, "conversa");
  const [width, height] = await displaySize();
  const middle = { x: width / 2, y: height / 2 };
  const shown = async () => (await phone.target()).map(node => ({ ...node, number: Number(node.text.match(/^Mensagem (\d+) de 300/)?.[1]) })).filter(({ number }) => number);
  const first = async () => (await shown())[0].number;
  const bottom = await first();
  await page.mouse.move(...await onPage(page, middle));
  for (let i = 0; i < 25; i++) {
    await page.mouse.wheel(0, -200);
    await sleep(60);
  }
  await sleep(1_500);
  const up = await first();
  console.log(`  rodinha: da mensagem ${bottom} à ${up}`);
  assert.ok(bottom - up >= 20, `25 passos da rodinha só andaram de ${bottom} a ${up}`);
  await page.mouse.wheel(0, 400);
  await until("a rodinha também desce", async () => await first() > up);
  const before = await first();
  await drag(page, { x: middle.x, y: height * 0.3 }, { x: middle.x, y: height * 0.7 });
  await until("arrastar para baixo mostra as anteriores", async () => await first() < before);
  await sleep(1_500);

  const row = (await shown())[4];
  const choose = name => panel.getByRole("radio", { name, exact: true }).click();
  const says = what => until(what, async () => (await shown()).some(({ text }) => text.startsWith(`Mensagem ${row.number} de 300`) && text.endsWith(`: ${what}`)));
  await choose("Toque longo");
  await click(page, row);
  await says("segurada");
  await choose("Duplo toque");
  await click(page, row);
  await says("dois toques");
  // A escolha vale para um clique só.
  await click(page, row);
  await says("um toque");

  await panel.getByRole("button", { name: "Notificações" }).click();
  await until("barra de avisos aberta", notificationsOpen);
  await sleep(SWITCHING_MS);
  await shot(page, "controle-7-avisos");
  await page.keyboard.press("Escape");
  await until("Esc fecha a barra", async () => !await notificationsOpen());
  const target = await inFront();
  await panel.getByRole("button", { name: "Recentes" }).click();
  await until("aplicativos recentes", async () => await inFront() !== target);
  await sleep(SWITCHING_MS);
  await page.keyboard.press("Home");
  await until("tela inicial", async () => !(await inFront()).startsWith("br.com.plantayraiz."));

  await panel.getByRole("button", { name: "Bloquear tela" }).click();
  await panel.getByRole("button", { name: "Bloquear agora" }).click();
  if (phone.api >= 28) {
    await page.getByText("Tela do celular bloqueada").waitFor();
    assert.match(await shell("dumpsys power"), /mWakefulness=(Asleep|Dozing)/);
    await shot(page, "controle-7-bloqueada");
  } else {
    // Antes do Android 9 nenhum aplicativo pode bloquear a tela assim: a página diz que não deu.
    await status(page, "não conseguiu executar");
    await page.getByRole("button", { name: "Encerrar transmissão" }).click();
  }
  await phone.stopped();
  await shell("input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard");
  assert.deepEqual(page.errors, []);
  await page.context().close();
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
  await status(page, "enviaria ou pagaria sem perguntar"); // há um botão de pagar na tela, e Enter poderia acioná-lo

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

/** Toca no ícone flutuante que o Android deixa sobre a tela para o serviço de acessibilidade, depois de ele parar no lugar. */
async function pressIcon(where) {
  let last;
  await finger(await until(`o ícone sobre ${where}`, async () => {
    const at = (await shell("dumpsys window windows")).match(/\bFloatingMenu\}:[\s\S]*?touchable region=SkRegion\(\((\d+),(\d+),(\d+),(\d+)\)/)?.slice(1).map(Number);
    const still = at && String(at) === String(last);
    last = at;
    return still && { x: (at[0] + at[2]) / 2, y: (at[1] + at[3]) / 2 };
  }));
}

// Até a 2.1, tocar no ícone desligava o serviço sem dizer nada, e o computador parava de comandar.
test("o ícone que o Android deixa sobre a tela abre a Planta y Raiz e não desliga os comandos", async t => {
  if (phone.api < 34) return t.skip("este ícone flutuante só foi conferido do Android 14 em diante");
  await shell(`pm grant ${APP} android.permission.POST_NOTIFICATIONS`);
  await withOurs();
  const names = ["accessibility_button_targets", "accessibility_button_mode"];
  const before = [];
  for (const name of names) before.push(await shell(`settings get secure ${name}`));
  try {
    await shell(`settings put secure accessibility_button_mode 1; settings put secure accessibility_button_targets ${SERVICE}; input keyevent HOME`);
    await sleep(SWITCHING_MS);
    const home = await inFront();
    await pressIcon("a tela inicial");
    // Primeiro vem a tela do aplicativo e, logo depois, o navegador com a plataforma.
    await until("a plataforma no lugar da tela inicial", async () => ![undefined, home, APP].includes(await inFront()));
    await sleep(SWITCHING_MS);
    await phone.phoneShot("controle-8-icone");
    console.log(`  o ícone abriu ${await inFront()}`);
    assert.ok((await shell("settings get secure enabled_accessibility_services")).includes(SERVICE), "o serviço continua ligado");

    const offered = async () => /Toque aqui para abrir a Planta y Raiz/.test(await shell("dumpsys notification --noredact"));
    await pressIcon("a plataforma");
    await sleep(4_000);
    assert.equal(await offered(), false, "com a plataforma já na frente, não há o que avisar");

    // Há fabricante que barra, sem dizer nada, o que um serviço abre. Com um aplicativo fixado na tela, o Android faz o mesmo.
    await phone.openTarget();
    const [, task] = (await shell("dumpsys activity activities")).match(/Task\{\S+ #(\d+)\b[^\n]*espelho\.alvo\b/);
    await shell(`am task lock ${task}`);
    await sleep(SWITCHING_MS);
    await pressIcon("o alvo");
    await until("o aviso no lugar da tela barrada", offered);
    assert.equal(await inFront(), TARGET, "a tela não abriu sozinha");
    await shell("am task lock stop; cmd statusbar expand-notifications");
    await tap("Toque aqui para abrir a Planta y Raiz");
    await until("a plataforma, pelo aviso", async () => ![TARGET, home].includes(await inFront()));
  } finally {
    await shell("am task lock stop");
    for (const [i, name] of names.entries()) await shell(before[i] === "null" ? `settings delete secure ${name}` : `settings put secure ${name} '${before[i]}'`);
    await shell("input keyevent HOME");
  }
});

test("com o serviço já ligado, um toque só permite tela e mouse, e vale para aquela sessão", async () => {
  // Ia escanear, e o serviço está desligado: o aplicativo explica, leva às configurações do Android e, quando a pessoa o
  // liga, volta sozinho, já com o leitor aberto.
  await withoutOurs();
  await shell(`am force-stop ${APP}; pm grant ${APP} android.permission.CAMERA`);
  await shell(`am start -W -a android.intent.action.VIEW -d plantayraizespelho://escanear ${APP}`);
  await find("Ligue o mouse do computador");
  await phone.phoneShot("controle-ligar-mouse");
  await tap("Abrir as configurações");
  await until("configurações do Android na frente", async () => await inFront() !== APP);
  await sleep(SWITCHING_MS);
  await phone.phoneShot("controle-ligar-mouse-android");
  // Girar o celular refaz a tela do aplicativo: ela precisa lembrar do que a pessoa ia fazer.
  await turn(1);
  await withOurs();
  await until("o leitor de QR Code aberto", async () => (await inFrontOf())[1]?.endsWith("ScanActivity"));
  await turn(0);

  // Quem segue sem ele não é perguntado de novo, e ainda pode ligá-lo no meio da transmissão.
  await withoutOurs();
  await shell(`am force-stop ${APP}`);
  const first = await phone.waitingPage();
  await phone.readCode(first.code);
  await tap("Continuar sem o mouse");
  await find("Continuar");
  for (const side of [1, 0]) {
    await turn(side);
    await sleep(SWITCHING_MS);
  }
  await find("Continuar");
  await phone.askCapture(first);
  const start = await find("android:id/button1");
  await finger(start);
  await status(first.page, "ao vivo");
  await tap(`${APP}:id/comandos_ativar`, { scroll: true });
  await until("configurações do Android na frente", async () => await inFront() !== APP);
  await sleep(SWITCHING_MS);
  await withOurs();
  await until("o aplicativo de volta", async () => await inFront() === APP);
  await first.page.getByRole("button", { name: "Encerrar transmissão" }).click();
  await phone.stopped();
  await first.page.context().close();

  const { page, ...computer } = await phone.waitingPage();
  await connect(phone, { page, ...computer }, "principal", start);
  const panel = page.getByRole("region", { name: "Comandos no celular" });
  await panel.getByRole("switch", { name: "Comandar pelo computador", checked: true }).waitFor();
  await until("a tela inicial do celular no lugar do aplicativo", async () => await inFront() !== APP);
  await phone.openTarget();
  await phone.showsTarget(page, true);
  await click(page, await spot("Somar"));
  await until("um toque, uma soma", async () => await count("Somas") === 1);
  await page.getByRole("button", { name: "Encerrar transmissão" }).click();
  await phone.stopped();
  await page.context().close();

  // A permissão não passa para a sessão seguinte: quem escolhe só a tela fica só com ela.
  const next = await phone.waitingPage();
  await connect(phone, next, "outro", start);
  await status(next.page, "ligue “Permitir que o computador toque nesta tela”");
  await sleep(2_500);
  assert.equal(await next.page.getByRole("region", { name: "Comandos no celular" }).count(), 0);
  assert.equal(await inFront(), APP, "sem o mouse, o aplicativo fica na tela");
  await next.page.getByRole("button", { name: "Encerrar transmissão" }).click();
  await phone.stopped();
  await next.page.context().close();
});
