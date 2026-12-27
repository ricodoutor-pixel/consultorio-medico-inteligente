// A página de produção no Chrome, com as funções SQL reais e WebRTC real, contra um celular simulado.
// Como rodar: page.mjs. O aplicativo Android de verdade é testado em android.test.mjs.
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { BRIDGE, COLORS, codeOf, mirror, openStage, picture, shot, status } from "./page.mjs";

const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36";

let stage, local, origin, open, readQr, asked;
before(async () => {
  stage = await openStage();
  ({ local, origin, open, readQr, asked } = stage);
});
after(() => stage?.close());

async function phoneFor(code, server = local.url, relay = false) {
  const phone = await stage.blank.newPage();
  await phone.addScriptTag({ path: fileURLToPath(new URL("simulated-phone.js", import.meta.url)) });
  const reply = await phone.evaluate(args => window.startPhone(...args), [server, code, relay]);
  return { phone, reply };
}

async function live(options) {
  const account = await local.account({ doctor: true });
  const page = await open(options, account);
  await page.goto(`${origin}/espelhamento`);
  const code = codeOf(await readQr(page));
  const { phone, reply } = await phoneFor(code);
  await phone.evaluate(() => window.phone.transmit());
  await status(page, "ao vivo");
  return { account, page, code, phone, reply };
}

const ended = async phone => (await phone.waitForFunction(() => window.phone.ended, null, { timeout: 10_000 })).jsonValue();

// Em pares: o teste do celular que some passa 30 segundos só esperando.
describe("espelhamento no navegador", { concurrency: 2 }, () => {

test("celular que some sem avisar: a imagem não fica parada como se estivesse ao vivo", async () => {
  const { page, phone, account } = await live();
  await phone.close();
  await status(page, "Reconectando");
  await mirror(page).getByRole("button", { name: "Gerar novo QR Code" }).waitFor({ timeout: 40_000 });
  assert.equal(await page.locator("video").count(), 0);
  // A página tira a imagem na hora e avisa o servidor em seguida.
  const inServer = async () => (await local.db.pool.query("SELECT status FROM public.phone_mirror_sessions WHERE owner_id = $1", [account.who.sub])).rows.map(row => row.status);
  for (const limit = Date.now() + 5_000; Date.now() < limit && String(await inServer()) !== "ended";) await sleep(100);
  assert.deepEqual(await inServer(), ["ended"]);
  await page.context().close();
});

test("sem login a página não abre; sem ser médico, não há QR Code", async () => {
  const visitor = await open();
  await visitor.goto(`${origin}/espelhamento`);
  await visitor.waitForURL(url => url.pathname === "/login" && url.searchParams.get("redirect") === "/espelhamento");
  const patient = await open({}, await local.account({}));
  await patient.goto(`${origin}/espelhamento`);
  await mirror(patient).getByText("O espelhamento é para médicos e administradores").waitFor();
  assert.equal(await mirror(patient).getByRole("img", { name: /QR Code/ }).count(), 0);
  assert.equal(await mirror(patient).getByRole("button").count(), 0);
  await visitor.context().close();
  await patient.context().close();
});

test("QR Code → autorização → tela ao vivo na janela quadrada → girar → encerrar no computador", async () => {
  const account = await local.account({ doctor: true });
  const page = await open({}, account);
  await page.goto(`${origin}/espelhamento`);
  await status(page, "Aguardando o celular");
  const url = await readQr(page);
  const code = codeOf(url);
  assert.ok(code, `conteúdo do QR: ${url}`);
  await shot(page, "1-qr");

  const { phone, reply } = await phoneFor(code);
  await status(page, "Celular encontrado");
  assert.ok(await mirror(page).getByText(reply.verify_code, { exact: true }).isVisible(), "o mesmo número nos dois lados");
  assert.equal(await page.locator("video").count(), 0, "nada aparece antes da autorização no Android");
  await shot(page, "2-numero");
  assert.deepEqual((await phoneFor(code)).reply, { error: "qr_invalid" }, "segundo celular");

  await phone.evaluate(() => window.phone.transmit());
  await status(page, "ao vivo");
  await page.waitForFunction(() => document.querySelector("video")?.videoWidth > 0);
  assert.deepEqual(await picture(page), { square: true, fit: "contain", vertical: true, ratio: 222, colors: COLORS });
  await shot(page, "3-ao-vivo");

  await phone.evaluate(() => window.phone.turn(1280, 576));
  await page.waitForFunction(() => { const v = document.querySelector("video"); return v.videoWidth > v.videoHeight; });
  await page.waitForTimeout(500);
  assert.deepEqual(await picture(page), { square: true, fit: "contain", vertical: false, ratio: 222, colors: COLORS });
  await shot(page, "4-girado");

  await page.getByRole("button", { name: "Encerrar transmissão" }).click();
  await mirror(page).getByText("Você encerrou a transmissão").waitFor();
  assert.equal(await page.locator("video").count(), 0);
  assert.equal(await ended(phone), "computer_stopped");
  await shot(page, "5-encerrado");
  assert.deepEqual((await phoneFor(code)).reply, { error: "qr_invalid" }, "QR reutilizado depois do fim");

  await page.getByRole("button", { name: "Gerar novo QR Code" }).click();
  await status(page, "Aguardando o celular");
  assert.notEqual(codeOf(await readQr(page)), code);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("com o endereço do computador escondido, como no Chrome de qualquer pessoa, a tela também chega", async () => {
  const usual = await openStage({ hiddenAddress: true });
  try {
    const page = await usual.open({}, await usual.local.account({ doctor: true }));
    await page.goto(`${usual.origin}/espelhamento`);
    const { phone } = await phoneFor(codeOf(await usual.readQr(page)), usual.local.url);
    await phone.evaluate(() => window.phone.transmit());
    await status(page, "ao vivo");
    const { rows } = await usual.local.db.pool.query("SELECT string_agg(payload::text, ' ') AS sent FROM public.phone_mirror_signals WHERE sender = 'host'");
    const addresses = [...rows[0].sent.matchAll(/candidate:\S+ \d+ \w+ \d+ (\S+) \d+ typ host/g)].map(([, address]) => address);
    assert.ok(addresses.length > 0 && addresses.every(address => address.endsWith(".local")), `endereços enviados pela página: ${addresses}`);
    assert.equal((await picture(page)).colors.join(), COLORS.join());
  } finally {
    await usual.close();
  }
});

test("encerrar no celular e recusar a autorização aparecem no computador com o motivo", async () => {
  const { page, phone } = await live();
  await phone.evaluate(() => window.phone.end("phone_stopped"));
  await mirror(page).getByText("A transmissão foi encerrada no celular").waitFor();
  assert.equal(await page.locator("video").count(), 0);

  const locked = await live();
  await locked.phone.evaluate(() => window.phone.end("capture_revoked"));
  await mirror(locked.page).getByText("Isso acontece quando a tela do celular apaga ou é bloqueada.").waitFor();
  await locked.page.context().close();

  await page.getByRole("button", { name: "Gerar novo QR Code" }).click();
  await status(page, "Aguardando o celular");
  const refused = await phoneFor(codeOf(await readQr(page)));
  await refused.phone.evaluate(() => window.phone.end("permission_denied"));
  await mirror(page).getByText("A transmissão não foi autorizada no celular. Nada foi enviado.").waitFor();
  await page.context().close();
});

test("aparelhos em redes que não se encontram: o computador diz o que fazer", async () => {
  const page = await open({}, await local.account({ doctor: true }));
  await page.goto(`${origin}/espelhamento`);
  // O celular só aceita o caminho por um TURN que não existe: a autorização chega, mas a conexão nunca abre.
  const { phone } = await phoneFor(codeOf(await readQr(page)), local.url, true);
  await phone.evaluate(() => window.phone.transmit());
  await sleep(4_000);
  assert.equal(await page.locator("video").count(), 0);
  // O aplicativo desiste sozinho depois de um tempo (MirrorCoreTest) e avisa assim:
  await phone.evaluate(() => window.phone.end("connection_lost"));
  await mirror(page).getByText("Tente com os dois no mesmo Wi-Fi: gere outro QR Code.").waitFor();
  await page.context().close();
});

test("QR Code vencido é trocado sozinho e o antigo não serve mais", async () => {
  const account = await local.account({ doctor: true });
  const page = await open({}, account);
  await page.goto(`${origin}/espelhamento`);
  const old = codeOf(await readQr(page));
  const shown = await page.locator('img[alt^="QR Code"]').getAttribute("src");
  await local.db.pool.query("UPDATE public.phone_mirror_sessions SET pair_expires_at = now() - interval '1 second' WHERE owner_id = $1", [account.who.sub]);
  assert.deepEqual((await phoneFor(old)).reply, { error: "qr_invalid" });
  await page.waitForFunction(src => { const img = document.querySelector('img[alt^="QR Code"]'); return img && img.src !== src; }, shown, { timeout: 10_000 });
  const fresh = codeOf(await readQr(page));
  assert.ok(fresh && fresh !== old);
  assert.equal((await phoneFor(fresh)).reply.error, undefined);
  await page.context().close();
});

test("QR Code que vence com a página fora de vista é trocado quando a pessoa volta a ela", async () => {
  const account = await local.account({ doctor: true });
  const page = await open({}, account);
  await page.goto(`${origin}/espelhamento`);
  const old = codeOf(await readQr(page));
  const sight = hidden => page.evaluate(value => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => value });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
  await sight(true);
  await local.db.pool.query("UPDATE public.phone_mirror_sessions SET pair_expires_at = now() - interval '1 second' WHERE owner_id = $1", [account.who.sub]);
  await mirror(page).getByText("O QR Code venceu").waitFor();
  await sight(false);
  const fresh = codeOf(await readQr(page));
  assert.ok(fresh && fresh !== old);
  assert.equal((await phoneFor(fresh)).reply.error, undefined);
  await page.context().close();
});

test("abrir o espelhamento também no celular não cancela o QR Code do computador", async () => {
  const account = await local.account({ doctor: true });
  const computer = await open({}, account);
  await computer.goto(`${origin}/espelhamento`);
  const code = codeOf(await readQr(computer));
  const phone = await open({ userAgent: ANDROID, viewport: { width: 390, height: 844 } }, account);
  await phone.goto(`${origin}/espelhamento`);
  await phone.getByRole("heading", { name: "Mostre este celular no computador" }).waitFor();
  assert.match(await phone.getByRole("link", { name: "Escanear QR Code" }).getAttribute("href"), /^intent:\/\/escanear#Intent;scheme=plantayraizespelho;package=br\.com\.plantayraiz\.espelho;/);
  await shot(phone, "celular-0-consultorio");
  await computer.waitForTimeout(2_500); // duas consultas do computador ao servidor
  await status(computer, "Aguardando o celular");
  assert.equal((await phoneFor(code)).reply.error, undefined, "o QR Code do computador continua valendo");

  // Um tablet ainda pode servir de janela, mas só com um toque.
  await phone.getByRole("button", { name: "Ver outro celular nesta tela" }).click();
  assert.ok(codeOf(await readQr(phone)));
  await phone.context().close();
  await computer.context().close();
});

test("no Android, instalar é baixar o aplicativo completo, em qualquer página", async () => {
  const phone = await open({ userAgent: ANDROID, viewport: { width: 390, height: 844 } });
  await phone.goto(`${origin}/`);
  await phone.locator("#instalar-app").getByRole("button", { name: "Instalar App Planta y Raiz" }).click();
  await phone.waitForURL(url => url.pathname === "/download" && url.searchParams.get("instalar") === "1");
  const app = phone.getByRole("link", { name: "Baixar para Android" });
  assert.deepEqual([await app.getAttribute("href"), await app.getAttribute("download")], ["/app/planta-y-raiz.apk", "planta-y-raiz-v2.apk"]);
  await shot(phone, "celular-instalar-plataforma");
  await phone.goto(`${origin}/download`);
  assert.equal(await phone.locator('a[href*="play.google.com"]').count(), 0, "não há aplicativo na Google Play");
  await phone.context().close();
});

test("sair da conta, encerrar a sessão de login em outro aparelho ou fechar a página para o celular", async () => {
  const signedOut = await live();
  const other = await signedOut.page.context().newPage();
  await other.goto(`${origin}/robots.txt`);
  // O aviso que o supabase-js manda às outras abas quando a pessoa sai da conta.
  await other.evaluate(() => new BroadcastChannel("sb-wodtrijccrliolbsvtyk-auth-token").postMessage({ event: "SIGNED_OUT", session: null }));
  await signedOut.page.waitForURL(url => url.pathname === "/login");
  assert.equal(await ended(signedOut.phone), "computer_stopped");
  await signedOut.page.context().close();

  const revoked = await live();
  await local.db.pool.query("DELETE FROM auth.sessions WHERE id = $1", [revoked.account.who.login]);
  assert.equal(await ended(revoked.phone), "signed_out");
  await mirror(revoked.page).getByRole("button", { name: "Gerar novo QR Code" }).waitFor();
  assert.equal(await revoked.page.locator("video").count(), 0);
  await revoked.page.context().close();

  const closed = await live();
  await closed.page.close({ runBeforeUnload: false });
  assert.match(await ended(closed.phone), /^(computer_stopped|channel_closed)$/);
  await closed.page.context().close();
});

test("Claude: só com autorização do celular, só a imagem conferida e só depois do clique", async () => {
  const setBridge = "INSERT INTO vault.secrets_plain VALUES ('MIRROR_ASSIST_URL', $1)";
  await local.db.pool.query(setBridge, [BRIDGE]);
  const { page, phone } = await live();
  try {
    const panel = page.getByRole("region", { name: "Orientação do Claude" });
    await panel.getByText("ligue no celular a opção").waitFor();
    assert.equal(await panel.getByRole("button").count(), 0, "o computador não consegue autorizar por conta própria");

    await phone.evaluate(() => window.phone.assist(true));
    await panel.getByLabel(/O que você quer fazer/).fill("Como aumento a letra?");
    await panel.getByRole("button", { name: "Escolher a imagem atual" }).click();
    const preview = panel.getByRole("img", { name: "Imagem escolhida para enviar ao Claude" });
    await preview.waitFor();
    await shot(page, "6-claude-conferir");
    const chosen = await preview.getAttribute("src");
    assert.equal(asked.length, 0, "nada vai antes do clique");
    await panel.getByRole("button", { name: "Conferi, enviar" }).click();
    await panel.getByText("Toque em Configurações").waitFor();
    await shot(page, "7-claude-resposta");
    assert.equal(asked.length, 1);
    assert.deepEqual(Object.keys(asked[0]).sort(), ["history", "image", "question", "session"]);
    assert.equal(`data:image/jpeg;base64,${asked[0].image}`, chosen, "vai exatamente a imagem conferida");
    assert.deepEqual([asked[0].question, asked[0].history], ["Como aumento a letra?", []]);

    await panel.getByLabel(/O que você quer fazer/).fill("E agora?");
    await panel.getByRole("button", { name: "Escolher a imagem atual" }).click();
    await preview.waitFor();
    await phone.evaluate(() => window.phone.assist(false));
    await panel.getByText("ligue no celular a opção").waitFor();
    assert.equal(await preview.count(), 0, "a imagem escolhida é descartada quando a autorização é retirada");
    assert.equal(asked.length, 1);
  } finally {
    await local.db.pool.query("DELETE FROM vault.secrets_plain WHERE name = 'MIRROR_ASSIST_URL'");
  }
  await page.context().close();
});

test("imagem que para de chegar não continua como ao vivo", async () => {
  const { page, phone } = await live();
  await phone.evaluate(() => { window.phone.frozen = true; });
  await status(page, "Esperando a imagem do celular");
  await phone.evaluate(() => { window.phone.frozen = false; });
  await status(page, "ao vivo");
  await page.context().close();
});

const commands = page => page.getByRole("region", { name: "Comandos no celular" });
/** O que chegou ao celular, sem os dados que o porteiro dele confere (CommandGateTest). */
const received = phone => phone.evaluate(() => window.phone.orders.map(({ t, session, epoch, seq, tick, geometry, ...order }) => order));
const near = (got, expected) => assert.ok(Object.entries(expected).every(([name, value]) => Math.abs(got[name] - value) < 0.01), JSON.stringify(got));
/** Onde está, na página, um ponto da imagem, de 0 a 1: em pé, a largura dela é 45% da altura da janela. */
async function aim(page) {
  const box = await mirror(page).boundingBox();
  return (x, y) => [box.x + box.width / 2 + (x - 0.5) * 0.45 * box.height, box.y + box.height * y];
}

test("comandos: só com a chave ligada no celular; o clique vai para o ponto certo e a resposta dele aparece", async () => {
  const { page, phone } = await live();
  const panel = commands(page);
  const orders = () => received(phone);
  const box = await mirror(page).boundingBox();
  const at = await aim(page);

  await page.getByText("Esta página não toca nem digita no celular").waitFor();
  const viewOnly = page.getByText("O aplicativo que está neste celular só mostra a tela");
  assert.equal(await viewOnly.count(), 0, "quem só assiste não precisa do aviso");
  await page.mouse.click(...at(0.25, 0.75));
  await viewOnly.waitFor();
  await shot(page, "8-so-mostra");
  await phone.evaluate(() => window.phone.control(false));
  await status(page, "ligue “Permitir que o computador toque nesta tela”");
  assert.equal(await viewOnly.count(), 0);
  await page.mouse.click(...at(0.25, 0.75));
  assert.equal(await panel.count(), 0);
  assert.deepEqual(await orders(), [], "sem a chave do celular, clicar na imagem não é comando");

  await phone.evaluate(() => window.phone.control(true));
  const toggle = panel.getByRole("switch", { name: "Comandar pelo computador", checked: true });
  await toggle.waitFor();
  assert.equal(await page.getByText("Esta página não toca nem digita no celular").count(), 0);
  await toggle.click();
  await page.mouse.click(...at(0.25, 0.75));
  assert.deepEqual(await orders(), [], "desligado aqui, clicar na imagem não é comando");
  await panel.getByRole("switch").click();
  await page.mouse.click(...at(0.25, 0.75));
  await status(page, "Feito no celular");
  const [tap] = await orders();
  assert.equal(tap.do, "tap");
  near(tap, { x: 0.25, y: 0.75 });
  await page.mouse.click(box.x + 10, box.y + box.height / 2);
  assert.equal((await orders()).length, 1, "a faixa preta não é tela do celular");

  await page.mouse.move(...at(0.5, 0.8));
  await page.mouse.down();
  await page.mouse.move(...at(0.5, 0.2), { steps: 5 });
  await page.mouse.up();
  await panel.getByRole("button", { name: "Voltar" }).click();
  await panel.getByLabel("Escrever no campo selecionado do celular").fill("Olá");
  await panel.getByRole("button", { name: "Escrever" }).click();
  await phone.waitForFunction(() => window.phone.orders.length === 4);
  const [, swipe, back, typed] = await orders();
  assert.equal(swipe.do, "swipe");
  near(swipe, { x: 0.5, y: 0.8, toX: 0.5, toY: 0.2 });
  assert.deepEqual([back, typed], [{ do: "go", to: "back" }, { do: "type", text: "Olá" }]);
  await shot(page, "8-comandos");

  await phone.evaluate(() => { window.phone.answer = "sensitive"; });
  await page.mouse.click(...at(0.5, 0.5));
  await status(page, "só pode ser feito com o dedo, no próprio celular");

  await phone.evaluate(() => window.phone.control(false));
  await panel.waitFor({ state: "detached" });
  await page.mouse.click(...at(0.5, 0.5));
  assert.equal((await orders()).length, 5, "chave desligada: o clique não sai daqui");
  await phone.evaluate(() => window.phone.control(true));
  await toggle.waitFor();

  // A área de transferência é a do computador de quem roda o teste: aqui fica só o que iria para ela.
  await page.evaluate(() => { navigator.clipboard.writeText = async text => { window.copied = text; }; });
  await panel.getByRole("button", { name: "Copiar instruções" }).click();
  await panel.getByRole("button", { name: "Instruções copiadas" }).waitFor();
  assert.match(await page.evaluate(() => window.copied), /^Esta aba mostra a tela do meu celular[\s\S]*espere o meu sim[\s\S]*Minha tarefa: $/);
  await shot(page, "8-instrucoes");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("celular como extensão do computador: segurar, rolar, escrever e usar em tela cheia", async () => {
  const { page, phone } = await live();
  const orders = () => received(phone);
  const count = async total => { await phone.waitForFunction(least => window.phone.orders.length >= least, total); return (await orders()).slice(total - 1); };
  await phone.evaluate(() => window.phone.control(true));
  await commands(page).getByRole("switch", { checked: true }).waitFor();
  let at = await aim(page);

  await page.mouse.move(...at(0.5, 0.3));
  await page.mouse.down();
  await sleep(600);
  await page.mouse.up();
  const [held] = await count(1);
  assert.deepEqual([held.do, held.hold], ["tap", true]);
  near(held, { x: 0.5, y: 0.3 });

  const scrolled = await page.evaluate(() => scrollY);
  await page.mouse.move(...at(0.5, 0.5));
  await page.mouse.wheel(0, 120);
  const [roll] = await count(2);
  assert.equal(roll.do, "swipe");
  near(roll, { x: 0.5, y: 0.5, toX: 0.5, toY: 0.5 - 120 / (await mirror(page).boundingBox()).height });
  assert.equal(await page.evaluate(() => scrollY), scrolled, "a rodinha rola o celular, não a página");

  // Depois de tocar num campo do celular, o teclado do computador escreve nele.
  await page.mouse.click(...at(0.5, 0.9));
  await count(3);
  await page.keyboard.type("Olá, 1ª consulta: ação");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Enter");
  await phone.waitForFunction(() => window.phone.orders.at(-1).key === "enter");
  const typed = (await orders()).slice(3);
  assert.equal(typed.filter(order => order.do === "type").map(order => order.text).join(""), "Olá, 1ª consulta: ação");
  assert.deepEqual(typed.slice(-2), [{ do: "key", key: "erase" }, { do: "key", key: "enter" }], "na ordem em que a pessoa apertou");

  // Desligar aqui descarta as letras que ainda esperavam a vez.
  await phone.evaluate(() => { window.phone.orders.length = 0; window.phone.slow = 1_000; });
  await page.keyboard.type("abc");
  await commands(page).getByRole("switch").click();
  await sleep(1_800);
  assert.deepEqual(await orders(), [{ do: "type", text: "a" }]);
  await phone.evaluate(() => { window.phone.slow = 0; window.phone.orders.length = 0; });
  await commands(page).getByRole("switch").click();

  /** Um botão por cima da janela cobriria um pedaço da tela do celular, e o clique ali seria dele. */
  const besideTheWindow = async name => {
    const [button, view] = [await page.getByRole("button", { name, exact: true }).boundingBox(), await mirror(page).boundingBox()];
    assert.ok(button.y + button.height <= view.y || button.x >= view.x + view.width, `"${name}" está em cima da janela`);
  };
  const { height } = await mirror(page).boundingBox();
  await besideTheWindow("Tela cheia");
  await page.getByRole("button", { name: "Tela cheia" }).click();
  await page.getByRole("button", { name: "Sair da tela cheia" }).waitFor();
  assert.ok((await mirror(page).boundingBox()).height > height * 1.2, "a imagem fica maior");
  await besideTheWindow("Sair da tela cheia");
  await besideTheWindow("Encerrar transmissão");
  at = await aim(page);
  await page.mouse.click(...at(0.25, 0.75));
  near((await count(1))[0], { x: 0.25, y: 0.75 });
  await shot(page, "10-tela-cheia");
  await phone.evaluate(() => window.phone.end("phone_stopped"));
  await mirror(page).getByText("A transmissão foi encerrada no celular").waitFor();
  await page.waitForFunction(() => document.fullscreenElement === null);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("dois cliques e botão de enviar: o segundo clique vai marcado e nunca confirma nada sozinho", async () => {
  const { page, phone } = await live();
  const orders = () => received(phone);
  const only = async total => { await phone.waitForFunction(least => window.phone.orders.length >= least, total); await sleep(300); const all = await orders(); assert.equal(all.length, total); return all; };
  const start = state => phone.evaluate(change => { window.phone.orders.length = 0; Object.assign(window.phone, change); }, state);
  await phone.evaluate(() => window.phone.control(true));
  await commands(page).getByRole("switch", { checked: true }).waitFor();
  const at = await aim(page);
  await page.mouse.dblclick(...at(0.5, 0.5));
  assert.deepEqual((await only(2)).map(order => [order.do, order.again]), [["tap", undefined], ["tap", true]]);

  // De fábrica, quem confirma um envio é o dedo, no celular: a página só avisa.
  const question = page.getByRole("alertdialog", { name: "Confirmar o toque" });
  await start({ asks: "Enviar", finger: true });
  await page.mouse.click(...at(0.8, 0.4));
  await status(page, "responda no celular se pode tocar em “Enviar”");
  await shot(page, "9-dedo");
  assert.equal(await question.count(), 0, "daqui não dá para confirmar");

  // Sem essa opção no celular, a pergunta é aqui, e nada acontece até a pessoa confirmar aquele botão, pelo nome. A imagem
  // toma a janela inteira, como a de um tablet: a pergunta aparece debaixo do mouse.
  await start({ finger: false });
  await phone.evaluate(() => window.phone.turn(1000, 1000));
  await page.waitForFunction(() => { const video = document.querySelector("video"); return video.videoWidth === video.videoHeight; });
  await page.mouse.click(...at(0.8, 0.8));
  await question.getByText("No celular, este botão é Enviar. Tocar nele?").waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.textContent), "Cancelar", "um Enter a mais não confirma");
  await shot(page, "9-confirmar");
  const [yes, no] = await Promise.all(["Sim, tocar", "Cancelar"].map(async name => {
    const box = await question.getByRole("button", { name }).boundingBox();
    return [box.x + box.width / 2, box.y + box.height / 2];
  }));
  await page.mouse.dblclick(...no);
  await question.waitFor({ state: "detached" });
  await only(1); // o segundo clique caiu na imagem, mas era da pergunta

  await start({});
  await page.mouse.click(...yes);
  await question.waitFor();
  await page.mouse.down({ clickCount: 2 });
  await page.mouse.up({ clickCount: 2 });
  const [first] = await only(1); // o segundo clique caiu em "Sim, tocar", mas era da imagem
  assert.ok(await question.isVisible());
  await question.getByRole("button", { name: "Sim, tocar" }).click();
  await status(page, "Feito no celular");
  assert.equal(await question.count(), 0);
  assert.deepEqual((await only(2))[1], { ...first, sure: "Enviar" });
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("a janela é quadrada e cabe na tela em computador e celular", async () => {
  const account = await local.account({ doctor: true });
  for (const [width, height] of [[1920, 1080], [1366, 768], [1024, 768], [390, 844]]) {
    const page = await open({ viewport: { width, height } }, account);
    await page.goto(`${origin}/espelhamento`);
    assert.ok(codeOf(await readQr(page)), `QR legível em ${width}x${height}`);
    const box = await mirror(page).boundingBox();
    assert.ok(Math.abs(box.width - box.height) < 1, `${width}x${height}: ${box.width}x${box.height}`);
    assert.ok(box.height <= height, `não cabe em ${width}x${height}`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `rolagem lateral em ${width}x${height}`);
    await shot(page, `tela-${width}x${height}`);
    await page.context().close();
  }
});

test("página do celular: tira o código do endereço, abre o aplicativo e orienta a instalar", async () => {
  const code = "0123456789abcdef0123456789abcdef";
  const phone = await open({ userAgent: ANDROID, viewport: { width: 390, height: 844 } });
  await phone.goto(`${origin}/espelhamento/celular#s=${code}`);
  const openApp = phone.getByRole("link", { name: "Abrir no aplicativo" });
  await openApp.waitFor();
  assert.ok(!phone.url().includes(code), "o código não fica no endereço");
  assert.match(await openApp.getAttribute("href"), new RegExp(`^intent://parear\\?s=${code}#Intent;scheme=plantayraizespelho;package=br\\.com\\.plantayraiz\\.espelho;`));
  assert.equal(await phone.getByRole("link", { name: "Baixar para Android" }).getAttribute("href"), "/app/planta-y-raiz.apk");
  await shot(phone, "celular-1-abrir");
  // O caminho de volta que o Chrome segue quando o aplicativo não está instalado.
  await phone.goto(`${origin}/espelhamento/celular?instalar=1#s=${code}`);
  await phone.getByRole("heading", { name: "Instale o aplicativo" }).waitFor();
  await shot(phone, "celular-2-instalar");
  // Voltar depois de instalar, com a aba recarregada pelo Android: o código continua lá.
  await phone.reload();
  assert.match(await openApp.getAttribute("href"), new RegExp(code));
  await phone.evaluate(() => sessionStorage.setItem("espelho:qr", sessionStorage.getItem("espelho:qr").replace(/^\d+/, String(Date.now() - 301_000))));
  await phone.reload();
  await phone.getByText("O QR Code que você leu já venceu").waitFor();
  assert.equal(await openApp.count(), 0);
  assert.match(await phone.getByRole("link", { name: "Escanear QR Code" }).getAttribute("href"), /^intent:\/\/escanear#/);
  await phone.context().close();

  const iphone = await open({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1" });
  await iphone.goto(`${origin}/espelhamento/celular#s=${code}`);
  await iphone.getByRole("heading", { name: "Este aparelho não é Android" }).waitFor();
  await iphone.context().close();
});

});
