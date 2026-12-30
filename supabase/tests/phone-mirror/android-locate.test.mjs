// A localização no aplicativo de verdade: ligar com a tela espelhada, ver no mapa da página, continuar depois do
// espelhamento, tocar e desligar. Só para o emulador: a posição é de mentira, dada pelo aplicativo-alvo. Como preparar: android.mjs.
//   MIRROR_TEST_APK=<app-espelho-debug.apk> node --test android-locate.test.mjs
import { after, afterEach, before, test } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { shot, status } from "./page.mjs";
import { SWITCHING_MS, openPhone } from "./android.mjs";
import { waitFor } from "./android-service.mjs";
import { adb, find, shell, tap } from "./phone.mjs";

const APP = "br.com.plantayraiz.espelho.debug";
const SCREEN = "br.com.plantayraiz.espelho";
const TARGET = "br.com.plantayraiz.espelho.alvo";

let phone, local, place, repeating;
before(async () => {
  phone = await openPhone({ app: APP, apk: process.env.MIRROR_TEST_APK });
  ({ local } = phone);
  await shell(`cmd location set-location-enabled true || settings put secure location_providers_allowed +gps; appops set ${TARGET} android:mock_location allow`);
  // Como um GPS, que não para de dizer onde está.
  repeating = setInterval(() => place && shell(`am broadcast --include-stopped-packages -n ${TARGET}/.PlaceReceiver --es lat ${place[0]} --es lon ${place[1]}`).catch(() => {}), 3_000);
});
afterEach(t => phone?.tidy(t));
after(() => {
  clearInterval(repeating);
  return phone?.close();
});

const notices = () => shell("dumpsys notification --noredact");
const service = async () => /LocateService[\s\S]{0,1500}isForeground=true/.test(await shell(`dumpsys activity services ${APP}`));
const openApp = async () => { await shell(`am start -W -n ${APP}/${SCREEN}.MainActivity`); await sleep(SWITCHING_MS); };
const panelOf = page => page.getByRole("region", { name: "Localização" });
/** A página mostra este lugar, com poucos metros de diferença. */
const sees = async (page, [lat, lon], limit) => {
  const link = panelOf(page).getByRole("link", { name: "Abrir no Google Maps" });
  await waitFor(`o mapa em ${lat}, ${lon}`, async () => {
    if (!await link.count()) return false;
    const [, a, b] = (await link.getAttribute("href")).match(/query=(-?[\d.]+),(-?[\d.]+)$/).map(Number);
    return Math.abs(a - lat) < 0.0005 && Math.abs(b - lon) < 0.0005;
  }, async () => `\na página diz: ${await panelOf(page).innerText()}`, limit);
};
/** Responde às perguntas do Android, uma por vez, como a pessoa que aceita. */
async function allowAll() {
  for (let i = 0; i < 4; i++) {
    const answer = await find(node => /:id\/permission_allow(_foreground_only)?_button$/.test(node.id) || node.text === "Desligar a localização" || node.text === "Abrir os ajustes do aplicativo");
    if (!answer.id.includes("permission_allow")) return;
    await shell(`input tap ${answer.x} ${answer.y}`);
    await sleep(SWITCHING_MS);
  }
}

test("liga com a tela espelhada, aparece no mapa, continua sem o espelhamento, toca e desliga", async () => {
  place = [-23.5614, -46.6559];
  const computer = await phone.live();
  const { page, account } = computer;
  await tap("Localização deste celular", { scroll: true });
  await find("Ver este celular no mapa");
  // A pessoa lê para qual conta está ligando, sem o e-mail inteiro.
  await find(new RegExp(`^A conta ${account.session.user.email.slice(0, 2)}\\*+@exemplo\\.test vai ver onde este celular está`));
  await phone.phoneShot("local-1-antes");
  assert.equal(await service(), false, "nada é ligado antes do sim");
  await tap("Ligar a localização", { scroll: true });
  await allowAll();
  await find("Localização ligada");
  await phone.phoneShot("local-2-ligada");
  assert.ok(await service());
  assert.match(await notices(), /vê onde este celular está/);

  await page.getByRole("button", { name: "Localização" }).click();
  await panelOf(page).getByText("Última notícia do celular").waitFor({ timeout: 60_000 });
  await sees(page, place, 60_000);
  await shot(page, "local-3-mapa");

  // Sem o espelhamento, a posição continua chegando; com o mapa aberto, em poucos segundos.
  await page.getByRole("button", { name: "Encerrar transmissão" }).click();
  await waitFor("o fim da captura", async () => !await phone.capturing());
  assert.ok(await service(), "a localização não depende do espelhamento");
  place = [-23.5505, -46.6333];
  await sees(page, place, 45_000);

  await panelOf(page).getByRole("button", { name: "Tocar o celular" }).click();
  await waitFor("o celular tocando", async () => /Estão procurando este celular/.test(await notices()), undefined, 45_000);
  await panelOf(page).getByText("O celular recebeu o pedido").waitFor({ timeout: 20_000 });
  await phone.phoneShot("local-4-tocando");
  await shell("cmd statusbar expand-notifications");
  await tap("Estão procurando este celular");
  await waitFor("o som calado", async () => !/Estão procurando este celular/.test((await notices()).split("mArchive")[0]));
  await shell("cmd statusbar collapse");

  await openApp();
  await tap("Localização ligada: ver ou desligar", { scroll: true });
  await tap("Desligar a localização", { scroll: true });
  await find("Ver este celular no mapa");
  assert.equal(await service(), false);
  await panelOf(page).getByText("A localização foi desligada no próprio celular").waitFor({ timeout: 20_000 });

  // Desligada continua desligada; ligar de novo não pede outro QR Code, e mantém o trajeto.
  await shell(`am force-stop ${APP}`);
  await openApp();
  await sleep(1_500);
  assert.equal(await service(), false);
  await tap("Localização deste celular", { scroll: true });
  await tap("Ligar a localização", { scroll: true });
  await find("Localização ligada");
  await panelOf(page).getByText("Última notícia do celular").waitFor({ timeout: 30_000 });
  assert.equal((await local.db.rpc(account.who, "phone_locate_view")).phones.length, 1, "o mesmo celular, não um segundo");

  // Tirado da conta pela página, o celular para sozinho.
  await panelOf(page).getByRole("button", { name: "Tirar este celular" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Tirar" }).click();
  await panelOf(page).getByText("Nenhum celular desta conta").waitFor();
  await waitFor("o serviço parado", async () => !await service(), undefined, 330_000);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("parado pelo Android ou depois de atualizado, avisa e volta com um toque", async () => {
  place = [-22.9711, -43.1822];
  const { page, account } = await phone.live();
  await tap("Localização deste celular", { scroll: true });
  await tap("Ligar a localização", { scroll: true });
  await allowAll();
  await find("Localização ligada");
  await page.getByRole("button", { name: "Encerrar transmissão" }).click();
  await waitFor("a primeira notícia", async () => (await local.db.rpc(account.who, "phone_locate_view")).phones[0]?.last, undefined, 60_000);

  await shell(`am force-stop ${APP}`);
  assert.equal(await service(), false);
  await openApp();
  await waitFor("o serviço de volta ao abrir o aplicativo", service);

  // Atualizar derruba o serviço, e o Android não o deixa voltar sozinho com a posição: sobra o aviso.
  await adb("install", "-r", process.env.MIRROR_TEST_APK);
  await waitFor("o aviso de que parou", async () => /A localização parou/.test(await notices()), undefined, 30_000);
  await shell("cmd statusbar expand-notifications");
  await tap("A localização parou");
  await find("Localização ligada");
  await waitFor("o serviço de volta pelo aviso", service);
  assert.doesNotMatch((await notices()).split("mArchive")[0], /A localização parou/);
  await page.context().close();
});

test("negada no Android, o aplicativo explica e mostra o caminho", async () => {
  await shell(`pm clear ${APP}`);
  const { page, account } = await phone.live();
  await tap("Localização deste celular", { scroll: true });
  await tap("Ligar a localização", { scroll: true });
  for (let i = 0; i < 4; i++) {
    const answer = await find(node => /:id\/permission_deny(_and_dont_ask_again)?_button$/.test(node.id) || node.text === "Abrir os ajustes do aplicativo");
    if (!answer.id.includes("permission_deny")) break;
    await shell(`input tap ${answer.x} ${answer.y}`);
    await sleep(SWITCHING_MS);
  }
  await find(/^O Android não deixou este aplicativo ver a localização/);
  await phone.phoneShot("local-5-negada");
  assert.equal(await service(), false);
  assert.deepEqual((await local.db.rpc(account.who, "phone_locate_view")).phones, [], "sem permissão, nada é ligado à conta");
  await tap("Abrir os ajustes do aplicativo", { scroll: true });
  await waitFor("os ajustes do Android", async () => /mCurrentFocus=.*settings/i.test(await shell("dumpsys window")));
  await status(page, "ao vivo");
  await page.getByRole("button", { name: "Encerrar transmissão" }).click();
  await phone.stopped();
  await page.context().close();
});
