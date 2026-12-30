// A Enfª Brisa na página de produção, no Chrome: o servidor dela é o de verdade, com o Gemini e o Pix de mentira, e o
// celular é simulado. Como rodar: page.mjs. O que o servidor recusa e cobra está em brisa-bridge.test.mjs.
import { after, afterEach, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { SERVICE } from "./db.mjs";
import { AT_ONCE, COLORS, aim, commands, confirm, jpeg, mirror, near, openStage, received, shot, status, until } from "./page.mjs";
import { NIGHT, imagesOf, outcome, says, wants } from "./providers.mjs";

let stage, local, providers;
before(async () => {
  stage = await openStage({ brisa: true });
  ({ local, providers } = stage);
});
after(() => stage?.close());

/** Médico com crédito e o celular ao vivo. `acts`: o aplicativo aceita comandos; `granted`: a pessoa ligou a Brisa nele. */
async function start({ acts = true, granted = true, cents = 1_000, admin = false, options } = {}) {
  const account = await local.account({ doctor: true, admin });
  if (cents) await local.db.rpc(SERVICE, "brisa_credit_adjust", { p_user: account.who.sub, p_cents: cents, p_note: "teste" });
  const { page, phone } = await stage.live(options, account);
  const panel = page.getByRole("region", { name: "Enfª Brisa" });
  const box = panel.getByLabel("Pedido para a Brisa");
  await panel.getByRole("button", { name: /^Saldo/ }).waitFor();
  if (acts) {
    await phone.evaluate(() => window.phone.control(true));
    await page.getByRole("tab", { name: "Mouse e teclado" }).waitFor();
  }
  if (granted) {
    await phone.evaluate(() => window.phone.brisa(true));
    await box.waitFor();
  }
  return {
    account, page, phone, panel, box, log: panel.getByRole("log"), orders: () => received(phone),
    /** Faz o pedido, com o roteiro do Gemini. Devolve a lista do que vai chegando a ele. */
    async ask(text, ...turns) {
      const asked = providers.script(text, ...turns);
      await box.fill(text);
      await panel.getByRole("button", { name: "Pedir à Brisa" }).click();
      return asked;
    },
    rest: () => panel.getByRole("button", { name: "Nova conversa" }).waitFor(),
  };
}

describe("Enfª Brisa no navegador", AT_ONCE, () => {

afterEach(async t => {
  if (t.passed) return;
  for (const page of stage.pages()) console.log(`  ${t.name}: ${(await page.getByRole("region", { name: "Enfª Brisa" }).innerText().catch(() => "página fechada")).slice(0, 800)}`);
});

test("ligada no celular, ela faz o que a pessoa pediu, mostra cada passo e cobra só o uso", async () => {
  const { page, phone, panel, box, log, ask, rest, orders } = await start({ granted: false });
  await panel.getByText("ligue no celular “Usar a Enfª Brisa”").waitFor();
  assert.equal(await box.count(), 0, "o computador não consegue ligar por conta própria");
  await shot(page, "20-brisa-desligada");
  await phone.evaluate(() => window.phone.brisa(true));
  await panel.getByRole("button", { name: "Responder mensagens" }).click();
  assert.match(await box.inputValue(), /^Abra a primeira conversa não lida do WhatsApp Business/);
  await shot(page, "21-brisa-comeco");

  const asked = await ask("Avise a Ana que eu me atraso",
    wants(["open_app", { app_name: "WhatsApp Business", intent: "Abrindo o WhatsApp Business" }]),
    wants(["click", { x: 500, y: 900, intent: "Tocando no campo da mensagem" }], ["type", { text: "Oi, Ana! Chego em 10 minutos.", intent: "Escrevendo a resposta" }]),
    says("A resposta para a Ana está escrita. Falta você enviar."));
  await panel.getByText("Trabalhando…").waitFor();
  await rest();
  assert.deepEqual(await orders(), [
    { do: "open", app: "WhatsApp Business" }, { do: "tap", x: 0.5, y: 0.9 }, { do: "type", text: "Oi, Ana! Chego em 10 minutos.", into: "end" },
  ]);
  const read = await log.innerText();
  for (const line of ["Avise a Ana", "Abrindo o WhatsApp Business", "Tocando no campo da mensagem", "Escrevendo a resposta", "Falta você enviar."]) assert.ok(read.includes(line), read);

  // Uma imagem por passo, e cada uma é a tela do celular, inteira.
  assert.deepEqual(asked.map(body => imagesOf(body).length), [1, 2, 3]);
  const first = await jpeg(stage.blank, imagesOf(asked[0])[0].data);
  assert.deepEqual(first, { width: 576, height: 1280, colors: COLORS });
  assert.ok(await phone.evaluate(() => window.phone.looks) >= 6, "o celular confere a tela antes e depois de cada imagem");

  const used = await panel.getByRole("button", { name: /^Saldo/ }).innerText();
  assert.match(used, /^Saldo R\$\s9,[5-9]\d$/, "saiu do saldo só o custo dos três passos");
  await panel.getByText("Preço, extrato e tipo de IA").click();
  await panel.getByRole("list", { name: "Extrato" }).getByText(/Uso · 3 passos/).waitFor();
  await shot(page, "22-brisa-feito");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("enviar é da pessoa: a pergunta fica sobre a imagem, a Brisa espera e recebe só a resposta", async () => {
  const { page, phone, panel, ask, rest, orders } = await start();
  const question = page.getByRole("alertdialog");
  await phone.evaluate(() => { window.phone.asks = { kind: "send", label: "Enviar", app: "WhatsApp Business", title: "Ana", chat: true, text: "Chego em 10 minutos.", more: false }; });
  const press = wants(["click", { x: 930, y: 910, intent: "Tocando em Enviar" }]);

  const asked = await ask("Envie", press, says("Enviado."));
  await question.getByRole("heading", { name: "Enviar esta mensagem para Ana?" }).waitFor();
  await panel.getByText("Leia a pergunta sobre a imagem").waitFor();
  await shot(page, "23-brisa-pergunta");
  await sleep(1_000);
  assert.deepEqual([asked.length, (await orders()).length], [1, 1], "ela não responde pela pessoa nem continua sozinha");
  await confirm(question.getByRole("button", { name: "Enviar", exact: true }));
  await rest();
  const [tap, sure] = await orders();
  assert.equal(tap.sure, undefined);
  assert.match(sure.sure, /^bilhete-\d+$/);
  near(sure, { x: 0.93, y: 0.91 });
  assert.match(outcome(asked[1]).nota, /confirmou/);

  const again = await ask("Envie outra", press, says("O que eu mudo?"));
  await question.getByRole("button", { name: "Cancelar" }).click();
  await rest();
  assert.match(outcome(again[1]).erro, /cancelou/);
  assert.equal((await orders()).length, 3, "cancelar não toca em nada");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("parar, pegar o mouse ou desligar no celular param a Brisa na hora", async () => {
  const { page, phone, panel, log, ask, rest, orders } = await start();
  const slowly = turn => async () => { await sleep(1_500); return turn; };
  const click = () => wants(["click", { x: 100, y: 100 }]);

  await ask("Primeiro", slowly(click()));
  await panel.getByRole("button", { name: "Parar" }).click();
  await rest();
  // O pedido seguinte espera o servidor terminar o que foi interrompido, sem a pessoa precisar tentar de novo.
  const next = await ask("Segundo", says("Certo."));
  await rest();
  assert.equal(next.length, 1);
  assert.deepEqual(await orders(), [], "o que o Gemini pediu depois da parada não chega ao celular");

  await ask("Terceiro", slowly(click()));
  await panel.getByText("Trabalhando…").waitFor();
  const at = await aim(page);
  await page.mouse.click(...at(0.25, 0.75));
  await log.getByText("Você mexeu no celular, então parei.").waitFor();
  await rest();
  await sleep(2_000);
  const mine = await orders();
  assert.equal(mine.length, 1);
  near(mine[0], { x: 0.25, y: 0.75 });

  await ask("Quarto", slowly(click()));
  await phone.evaluate(() => window.phone.brisa(false));
  await panel.getByText("ligue no celular “Usar a Enfª Brisa”").waitFor();
  await sleep(2_000);
  assert.equal((await orders()).length, 1);
  await phone.evaluate(() => window.phone.brisa(true));
  await log.getByText("a autorização no celular terminou, então parei").waitFor();
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("tela de senha ou de banco não vira imagem, e a pessoa resolve no celular", async () => {
  const { page, phone, panel, ask, rest } = await start();
  await phone.evaluate(() => { window.phone.sight = "sensitive"; });
  const asked = await ask("Continue daqui", wants(["pedir_ajuda", { motivo: "Digite a senha no celular e clique em Continuar." }]), says("Obrigada."));
  const goOn = panel.getByRole("button", { name: "Continuar" });
  await goOn.waitFor();
  assert.equal(imagesOf(asked[0]).length, 0);
  assert.match(asked[0].input[0].content[1].text, /protegida e a imagem não foi enviada/);
  await shot(page, "24-brisa-ajuda");
  // Um campo de senha no alto, à esquerda: a tela pode ir, com essa parte coberta.
  await phone.evaluate(() => { Object.assign(window.phone, { sight: "done", cover: [[0, 0, 0.5, 0.5]] }); });
  await goOn.click();
  await rest();
  assert.deepEqual((await jpeg(stage.blank, imagesOf(asked[1])[0].data)).colors, ["preto", ...COLORS.slice(1)]);

  // Até um aplicativo lento abrir, o celular não tem o que conferir: a imagem espera, em vez de a tela passar por protegida.
  await phone.evaluate(() => { window.phone.sight = "failed"; setTimeout(() => { window.phone.sight = "done"; }, 3_500); });
  const slow = await ask("E agora?", says("Abriu."));
  await rest();
  assert.deepEqual([imagesOf(slow[0]).length, /protegida/.test(JSON.stringify(slow[0].input.at(-1)))], [2, false]);

  // Mensagem de paciente com sinal de urgência: aviso forte, e ela espera.
  await ask("Veja o que chegou", wants(["pedir_ajuda", { motivo: "Ana, no WhatsApp Business, diz que está com dor no peito.", urgente: true }]));
  const alert = panel.getByRole("alert");
  await alert.getByText("dor no peito").waitFor();
  assert.match(await alert.innerText(), /Atenção: veja agora/);
  const calling = page.getByRole("alert").filter({ hasText: "está chamando você" });
  await calling.getByText("dor no peito").waitFor();
  assert.equal(await phone.evaluate(() => window.phone.alarm), true, "o celular também toca");
  await shot(page, "25-brisa-urgente");
  await calling.getByRole("button", { name: "Já vi, parar o som" }).click();
  await calling.waitFor({ state: "detached" });
  await until(() => phone.evaluate(() => !window.phone.alarm), "o celular para de tocar");
  assert.ok(await alert.isVisible(), "calar o som não responde por ela");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("modo noite: confere sozinha, não envia, chama se for grave, volta quando chega mensagem e solta quando a pessoa pega o celular", async () => {
  const { account, page, phone, panel, log, orders } = await start();
  const asked = providers.script(NIGHT,
    wants(["open_app", { app_name: "WhatsApp Business", intent: "Abrindo o WhatsApp Business" }]),
    wants(["pedir_ajuda", { motivo: "Ana, no WhatsApp Business, diz que está com dor no peito.", urgente: true }]),
    wants(["click", { x: 930, y: 910, intent: "Tocando em Enviar" }]),
    says("Beto: deixei a resposta escrita. Ana: precisa de você."),
    async () => { await sleep(3_000); return wants(["click", { x: 100, y: 100 }]); });
  const night = panel.getByRole("group", { name: "Modo noite" });
  await phone.evaluate(() => { window.phone.asks = { kind: "send", label: "Enviar", app: "WhatsApp Business", title: "Beto", chat: true, text: "Oi", more: false }; });
  await night.getByRole("button", { name: "Cuidar enquanto descanso" }).click();
  await night.getByText("não substitui o 192 (SAMU) nem o 188 (CVV)").waitFor();
  await shot(page, "30-brisa-noite");
  await night.getByRole("button", { name: "Começar o modo noite" }).click();
  await night.getByText("Modo noite ligado").waitFor();

  const calling = page.getByRole("alert").filter({ hasText: "está chamando você" });
  await calling.getByText("dor no peito").waitFor();
  await log.getByText("Ana: precisa de você.").waitFor();
  await shot(page, "31-brisa-noite-alarme");
  assert.match(outcome(asked[2]).resposta, /O alarme está tocando/);
  assert.match(outcome(asked[3]).erro, /cancelou/, "de noite, ninguém confirma um envio");
  assert.equal((await orders()).filter(order => order.sure).length, 0);
  assert.equal(await page.getByRole("alertdialog").count(), 0);
  assert.deepEqual(await phone.evaluate(() => [window.phone.alarm, window.phone.night]), [true, true]);
  await calling.getByRole("button", { name: "Já vi, parar o som" }).click();
  await until(() => phone.evaluate(() => !window.phone.alarm), "o celular para de tocar");
  const { rows } = await local.db.pool.query("SELECT expires_at - paired_at = interval '10 hours' AS all_night FROM public.phone_mirror_sessions WHERE owner_id = $1", [account.who.sub]);
  assert.deepEqual(rows, [{ all_night: true }]);

  await sleep(8_000);
  assert.equal(asked.length, 4, "tela parada não gasta nada");
  const before = (await orders()).length;
  await phone.evaluate(() => { window.phone.message = true; });
  await night.getByText("2 voltas até agora").waitFor({ timeout: 75_000 });
  // No meio da volta, a pessoa pega o celular: a Brisa solta na hora.
  await phone.evaluate(() => window.phone.touch());
  await log.getByText("Você pegou o celular, então parei.").waitFor();
  await sleep(4_000);
  assert.equal((await orders()).length, before, "com a pessoa mexendo, ela não toca em nada");
  await night.getByRole("button", { name: "Desligar o modo noite" }).click();
  await night.getByText("Você desligou o modo noite.").waitFor();
  await until(() => phone.evaluate(() => !window.phone.night), "o celular volta ao normal");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

// AccountContext: administrador sem mexer na página por 30 minutos sai da conta, e a sessão do celular cai junto.
test("conta de administrador, que sai sozinha, não começa uma noite que não terminaria", async () => {
  const { page, phone, panel } = await start({ admin: true });
  const night = panel.getByRole("group", { name: "Modo noite" });
  await night.getByRole("button", { name: "Cuidar enquanto descanso" }).click();
  await night.getByRole("button", { name: "Começar o modo noite" }).click();
  await night.getByText("contas de administrador saem sozinhas depois de 30 minutos").waitFor();
  assert.equal(await night.getByText("Modo noite ligado").count(), 0);
  assert.equal(await phone.evaluate(() => window.phone.night), false);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("no aplicativo que só mostra a tela, ela vê e explica, sem tocar em nada", async () => {
  const { page, phone, panel, log, ask, rest, orders } = await start({ acts: false });
  await panel.getByText("Este celular só mostra a tela").waitFor();
  assert.equal(await page.getByRole("tab").count(), 0);
  const asked = await ask("O que eu faço aqui?", says("1. Toque no botão verde."));
  await rest();
  await log.getByText("1. Toque no botão verde.").waitFor();
  assert.deepEqual([asked[0].tools, imagesOf(asked[0]).length], [undefined, 1]);
  assert.deepEqual([await orders(), await phone.evaluate(() => window.phone.looks)], [[], 0], "este aplicativo não recebe nenhuma ordem");
  await shot(page, "26-brisa-orienta");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("sem saldo: o Pix é feito na própria página e o crédito entra sozinho", async () => {
  const { account, page, panel, box, ask, rest } = await start({ cents: 0 });
  await panel.getByText("Seu saldo acabou").waitFor();
  await box.fill("Oi");
  assert.ok(await panel.getByRole("button", { name: "Pedir à Brisa" }).isDisabled());
  await panel.getByRole("button", { name: /^Saldo/ }).click();
  const credit = panel.getByRole("group", { name: "Colocar crédito" });
  await credit.getByRole("button", { name: /20,00/ }).click();
  await credit.getByRole("img", { name: /QR Code do Pix de R\$\s20,00/ }).waitFor();
  await shot(page, "27-brisa-pix");
  await page.evaluate(() => { navigator.clipboard.writeText = async text => { window.copied = text; }; });
  await credit.getByRole("button", { name: "Copiar código Pix" }).click();
  await credit.getByRole("button", { name: "Código copiado" }).waitFor();
  assert.match(await page.evaluate(() => window.copied), /^pix-copia-e-cola-\d+$/);

  const { rows: [{ payment_id }] } = await local.db.pool.query("SELECT payment_id FROM public.brisa_credit_topups WHERE user_id = $1", [account.who.sub]);
  providers.mark(payment_id, "approved");
  await credit.getByText(/Pix recebido. Seu saldo é R\$\s20,00/).waitFor();
  assert.equal(await credit.getByRole("img").count(), 0);
  await credit.getByRole("button", { name: "Fechar" }).click();
  await ask("Oi", says("Oi! Como posso ajudar?"));
  await rest();
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("quando o Gemini falha, ela diz por quê, não cobra e tenta de novo com um clique", async () => {
  const { page, panel, log, ask, rest } = await start();
  const asked = await ask("Oi", () => [503, { error: { code: "service_unavailable", message: "cheio" } }], says("Voltei."));
  await panel.getByText("A IA do Google está cheia agora").waitFor();
  assert.match(await panel.getByRole("button", { name: /^Saldo/ }).innerText(), /R\$\s10,00$/);
  await panel.getByRole("button", { name: "Tentar de novo" }).click();
  await rest();
  await log.getByText("Voltei.").waitFor();
  assert.equal(asked.length, 2);
  await page.context().close();
});

test("em tela cheia a conversa fica ao lado da imagem, e tudo cabe em telas menores", async () => {
  const { page, phone, panel, ask, rest } = await start();
  await ask("Oi", says("Oi! O que vamos fazer?"));
  await rest();
  const window = await mirror(page).boundingBox();
  const talk = await panel.boundingBox();
  assert.ok(talk.x >= window.x + window.width, "ao lado, sem cobrir a tela do celular");
  assert.ok(talk.width >= 400, `coluna da conversa com ${talk.width} px`);
  await page.getByRole("button", { name: "Tela cheia" }).click();
  await page.getByRole("button", { name: "Sair da tela cheia" }).waitFor();
  assert.ok((await mirror(page).boundingBox()).height > window.height * 1.2);
  assert.ok(await panel.isVisible());
  await shot(page, "28-brisa-tela-cheia");
  await page.getByRole("tab", { name: "Mouse e teclado" }).click();
  await commands(page).waitFor();
  assert.equal(await panel.isVisible(), false);
  await page.getByRole("tab", { name: "Enfª Brisa" }).click();
  await panel.getByText("Oi! O que vamos fazer?").waitFor();
  await page.getByRole("button", { name: "Sair da tela cheia" }).click();
  for (const [width, height] of [[1920, 1080], [1024, 768], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await until(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `sem rolagem lateral em ${width}x${height}`);
    await shot(page, `29-brisa-${width}x${height}`);
  }
  await phone.evaluate(() => window.phone.end("phone_stopped"));
  await status(page, "Sem transmissão");
  assert.equal(await panel.count(), 0);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

});

// É assim que ela nasce. Fora do grupo, porque a chave é uma só para todas as contas.
test("sem o alarme de saúde, ela avisa que não avalia gravidade, e uma recusa do Gemini não toca nada", async () => {
  await local.db.pool.query("UPDATE public.brisa_credit_settings SET health_alarm = false");
  const { page, phone, panel, ask } = await start();
  const night = panel.getByRole("group", { name: "Modo noite" });
  await night.getByRole("button", { name: "Cuidar enquanto descanso" }).click();
  await night.getByText("não avalia se uma mensagem é grave e não acorda você por isso").waitFor();
  assert.equal(await night.getByText("parecer grave").count(), 0);
  await shot(page, "32-brisa-sem-alarme");
  await ask("Veja o que chegou", [200, { status: "failed", steps: [], usage: {} }]);
  await panel.getByText("se recusou a continuar a partir desta tela").waitFor();
  assert.equal(await page.getByText("está chamando você").count(), 0);
  assert.equal(await phone.evaluate(() => window.phone.alarm), false);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
