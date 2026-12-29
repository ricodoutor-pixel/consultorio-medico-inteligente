// O mapa da página de produção, no Chrome, com as funções SQL de verdade: o celular é quem lê o QR Code, liga a localização
// e manda notícias pelo mesmo caminho do aplicativo. As ruas do mapa vêm de fora e aqui não carregam.
//   Como rodar: page.mjs. Quem pode ver o quê está em locate.test.mjs.
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { openStage, shot, until } from "./page.mjs";

let stage, local;
before(async () => {
  stage = await openStage();
  ({ local } = stage);
});
after(() => stage?.close());

const ANON = null;
const point = (minutesAgo, lat, lon, accuracy = 12) => ({ at: Date.now() - minutesAgo * 60_000, lat, lon, accuracy });
const day = daysAgo => new Date(Date.now() - daysAgo * 86_400_000).toLocaleDateString("en-CA");

/** Um celular desta conta com a localização ligada. */
async function tracked(account, name) {
  const { code } = await local.db.rpc(account.who, "phone_mirror_create");
  const { session, secret } = await local.db.rpc(ANON, "phone_mirror_claim", { p_code: code });
  const { key } = await local.db.rpc(ANON, "phone_locate_link", { p_session: session, p_secret: secret, p_name: name });
  return { report: body => local.db.rpc(ANON, "phone_locate_report", { p_key: key, p_report: { now: Date.now(), ...body } }) };
}
/** A página com o mapa aberto. `look` adianta a próxima consulta, que viria em até 10 segundos. */
async function open(account, options) {
  const page = await stage.open(options, account);
  await page.goto(`${stage.origin}/espelhamento`);
  await page.getByRole("button", { name: "Localização" }).click();
  const panel = page.getByRole("region", { name: "Localização" });
  await panel.getByRole("heading", { name: "Onde está o celular" }).waitFor();
  return { page, panel, says: text => panel.getByRole("status").filter({ hasText: text }).waitFor(), look: () => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))) };
}
const age = (account, minutes, column = "seen_at") => local.db.pool.query(`UPDATE public.phone_trackers SET ${column} = now() - make_interval(mins => $2) WHERE owner_id = $1`, [account.who.sub, minutes]);

describe("localização no navegador", { concurrency: 2 }, () => {

test("sem celular ligado ensina a ligar, e ele aparece sozinho quando a pessoa liga", async () => {
  const account = await local.account({ doctor: true });
  const { page, panel, says } = await open(account);
  await panel.getByText("Nenhum celular desta conta está com a localização ligada").waitFor();
  await panel.getByText("Localização deste celular").waitFor();
  await shot(page, "40-localizacao-vazia");
  const phone = await tracked(account, "POCO C75");
  await says("O celular ainda não mandou a posição");
  assert.equal(await panel.getByRole("region", { name: "Mapa" }).count(), 0, "sem posição, não há mapa para mostrar");
  await phone.report({ points: [point(0, -23.561, -46.656)], battery: 80 });
  await panel.getByRole("region", { name: "Mapa" }).waitFor();
  await panel.getByRole("button", { name: "Fechar" }).click();
  await panel.waitFor({ state: "detached" });
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("mostra onde está, por onde passou, a bateria, os passos e os andares, e acompanha o celular", async () => {
  const account = await local.account({ doctor: true });
  const phone = await tracked(account, "POCO C75");
  await phone.report({
    points: [point(180, -23.5505, -46.6333), point(120, -23.5558, -46.6396), point(60, -23.5614, -46.6559), point(1, -23.5672, -46.6485, 18)],
    battery: 64, days: { [day(0)]: { steps: 4321, floors: 7 }, [day(1)]: { steps: 1, floors: 1 } },
  });
  const { page, panel, says, look } = await open(account);
  await says("Última notícia do celular: agora.");
  const map = panel.getByRole("region", { name: "Mapa" });
  await map.waitFor();
  assert.equal(await map.locator("path.leaflet-interactive").count(), 3, "o caminho, a margem de erro e o celular");
  await panel.getByText("Posição de há 1 minuto, com erro de até 18 m.").waitFor();
  await panel.getByText("Bateria: 64%").waitFor();
  await panel.getByText(/^Percorreu \d,\d km em 24 horas\.$/).waitFor();
  assert.deepEqual(await panel.getByRole("row").allInnerTexts().then(rows => rows.map(row => row.split("\t").slice(1))), [["4.321 passos", "7 andares"], ["1 passo", "1 andar"]]);
  assert.match(await panel.getByRole("link", { name: "Abrir no Google Maps" }).getAttribute("href"), /query=-23\.5672,-46\.6485$/);
  assert.equal(await panel.getByRole("link", { name: "Localizador do Google" }).getAttribute("href"), "https://www.google.com/android/find");
  await shot(page, "41-localizacao");

  // Voltar no tempo põe outro ponto no mapa e diz a hora; no fim da linha, é de novo o celular.
  const time = panel.getByRole("slider");
  await time.focus();
  await page.keyboard.press("Home");
  await panel.getByText(`Onde estava às ${new Date(Date.now() - 180 * 60_000).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }).slice(0, 4)}`).waitFor();
  assert.equal(await map.locator("path.leaflet-interactive").count(), 4);
  await page.keyboard.press("End");
  await panel.getByText("Arraste para ver por onde passou").waitFor();

  await phone.report({ points: [point(0, -23.5700, -46.6400, 9)], battery: 63, days: { [day(0)]: { steps: 5000, floors: 7 } } });
  await look();
  await panel.getByText("Bateria: 63%").waitFor();
  await panel.getByText("Posição de agora, com erro de até 9 m.").waitFor();
  // Arrastar o mapa solta o celular; o botão volta para ele.
  const box = await map.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2 + 60, { steps: 6 });
  await page.mouse.up();
  await map.getByRole("button", { name: "Voltar ao celular" }).click();
  await map.getByRole("button", { name: "Voltar ao celular" }).waitFor({ state: "detached" });
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("tocar o celular: o pedido fica esperando, chega uma vez, e vence se ele não der notícia", async () => {
  const account = await local.account({ doctor: true });
  const phone = await tracked(account, "POCO C75");
  await phone.report({ points: [point(0, -23.561, -46.656)] });
  const { page, panel, says, look } = await open(account);
  const call = panel.getByRole("button", { name: "Tocar o celular" });
  await call.click();
  await says("Pedido feito. O celular toca assim que der notícia");
  assert.equal((await phone.report({})).ring, true);
  assert.equal((await phone.report({})).ring, false);
  await look();
  await says("O celular recebeu o pedido");

  await call.click();
  await says("Pedido feito.");
  await age(account, 16, "ring_at");
  await age(account, 17);
  await look();
  await says("O celular não deu notícia em 15 minutos, e o pedido venceu.");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("apagar o trajeto e tirar o celular pedem confirmação", async () => {
  const account = await local.account({ doctor: true });
  const phone = await tracked(account, "POCO C75");
  await phone.report({ points: [point(9, -23.55, -46.63), point(0, -23.561, -46.656)], battery: 50 });
  const { page, panel } = await open(account);
  const sure = page.getByRole("alertdialog");
  const map = panel.getByRole("region", { name: "Mapa" });
  await map.waitFor();
  await panel.getByRole("button", { name: "Apagar o trajeto" }).click();
  await shot(page, "42-localizacao-apagar");
  await sure.getByRole("button", { name: "Cancelar" }).click();
  await sure.waitFor({ state: "detached" });
  assert.equal(await map.count(), 1);
  await panel.getByRole("button", { name: "Apagar o trajeto" }).click();
  await sure.getByRole("button", { name: "Apagar" }).click();
  await map.waitFor({ state: "detached" });
  await panel.getByText("Bateria: 50%").waitFor();
  await panel.getByRole("button", { name: "Tirar este celular" }).click();
  await sure.getByRole("button", { name: "Tirar" }).click();
  await panel.getByText("Nenhum celular desta conta").waitFor();
  assert.deepEqual(await phone.report({}), { error: "removed" });
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("diz quando o celular sumiu e quando desligaram a localização nele", async () => {
  const account = await local.account({ doctor: true });
  const phone = await tracked(account, "POCO C75");
  await phone.report({ points: [point(2, -23.561, -46.656)] });
  await age(account, 25);
  const { page, panel, says, look } = await open(account);
  await says("Sem notícia do celular há 25 minutos.");
  await panel.getByRole("region", { name: "Mapa" }).waitFor();
  await phone.report({ off: true });
  await look();
  await says("A localização foi desligada no próprio celular agora.");
  assert.equal(await panel.getByRole("button", { name: "Tocar o celular" }).count(), 0);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("dois celulares, em tela pequena: escolhe qual ver, e nada passa da borda", async () => {
  const account = await local.account({ doctor: true });
  await (await tracked(account, "Tablet da clínica")).report({ points: [point(3, -22.9, -43.17)], battery: 20 });
  await (await tracked(account, "POCO C75")).report({ points: [point(9, -23.55, -46.63), point(0, -23.561, -46.656)], battery: 91, days: { [day(0)]: { steps: 12345, floors: null } } });
  const { page, panel } = await open(account, { viewport: { width: 390, height: 844 } });
  const pick = panel.getByRole("group", { name: "Celular" });
  await pick.getByRole("radio", { name: "Tablet da clínica" }).click();
  await panel.getByText("Bateria: 20%").waitFor();
  await pick.getByRole("radio", { name: "POCO C75" }).click();
  await panel.getByText("Bateria: 91%").waitFor();
  await panel.getByText("Este celular não tem o sensor que conta andares.").waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "a página não rola para o lado");
  await panel.scrollIntoViewIfNeeded();
  await shot(page, "43-localizacao-390x844");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("ao sair da conta o mapa some; sem conta, o botão nem aparece", async () => {
  const account = await local.account({ doctor: true });
  await (await tracked(account, "POCO C75")).report({ points: [point(0, -23.561, -46.656)] });
  const { page, panel, look } = await open(account);
  await panel.getByRole("region", { name: "Mapa" }).waitFor();
  await local.db.pool.query("DELETE FROM auth.sessions WHERE id = $1", [account.who.login]);
  await look();
  await until(async () => await panel.count() === 0 || await panel.getByRole("alert").filter({ hasText: "Entre de novo na sua conta" }).count() === 1, "a página avisa que a conta saiu");
  await page.context().close();

  const visitor = await stage.open();
  await visitor.goto(`${stage.origin}/espelhamento/celular`);
  await visitor.getByRole("heading").first().waitFor();
  assert.equal(await visitor.getByRole("button", { name: "Localização" }).count(), 0);
  await visitor.context().close();
});

});
