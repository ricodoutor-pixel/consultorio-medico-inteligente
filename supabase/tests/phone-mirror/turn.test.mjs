// Caminho pelo TURN: quando o celular e o computador não se enxergam, todo o vídeo passa por ele. Usa um coturn de verdade,
// com infra/turn/turnserver.conf, e a credencial temporária que o banco emite. Além das variáveis de page.mjs:
//   MIRROR_TEST_TURN_SECRET=<conteúdo do arquivo segredo>    MIRROR_TEST_TURN_HOST=<endereço, com a porta 3478 em UDP e TCP>
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { LOOPBACK, codeOf, onlyRelay, openStage, picture, route, status } from "./page.mjs";

const SECRET = process.env.MIRROR_TEST_TURN_SECRET;
const HOST = process.env.MIRROR_TEST_TURN_HOST;
const url = transport => `turn:${HOST}:3478?transport=${transport}`;
/** A mesma conta de _phone_mirror_ice, para montar credenciais que o banco nunca emitiria. */
const credential = (validFor, secret = SECRET) => {
  const username = `${Math.floor(Date.now() / 1000) + validFor}:device-teste`;
  return { username, credential: createHmac("sha1", secret).update(username).digest("base64") };
};

let stage;
before(async () => {
  assert.ok(SECRET && HOST, "faltam MIRROR_TEST_TURN_SECRET e MIRROR_TEST_TURN_HOST");
  stage = await openStage({ flags: [LOOPBACK] });
});
after(() => stage?.close());

for (const transport of ["udp", "tcp"]) test(`sem caminho direto, a tela chega só pelo TURN (${transport})`, async () => {
  const { local, origin } = stage;
  await local.db.pool.query("INSERT INTO vault.secrets_plain VALUES ('MIRROR_TURN_SECRET', $1), ('MIRROR_TURN_URLS', $2)", [SECRET, url(transport)]);
  const page = await stage.open({}, await local.account({ doctor: true }));
  try {
    await onlyRelay(page);
    await page.goto(`${origin}/espelhamento`);
    const phone = await stage.blank.newPage();
    await phone.addScriptTag({ path: fileURLToPath(new URL("simulated-phone.js", import.meta.url)) });
    await phone.evaluate(([api, code]) => window.startPhone(api, code, true), [local.url, codeOf(await stage.readQr(page))]);
    await phone.evaluate(() => window.phone.transmit());
    await status(page, "ao vivo");
    assert.equal((await picture(page)).ratio, 222);
    assert.deepEqual(await route(page), { here: "relay", there: "relay", by: transport });
    await phone.close();
  } finally {
    await local.db.pool.query("DELETE FROM vault.secrets_plain WHERE name LIKE 'MIRROR_TURN_%'");
    await page.context().close();
  }
});

/** Cliente TURN mínimo (RFC 8656) por TCP, para ver o código de cada resposta. */
async function client({ username, credential }) {
  const socket = net.connect(3478, HOST);
  await new Promise((resolve, reject) => { socket.once("connect", resolve); socket.once("error", reject); });
  let received = Buffer.alloc(0), wake = () => {};
  socket.on("data", data => { received = Buffer.concat([received, data]); wake(); });
  const attribute = (type, value) => { const head = Buffer.alloc(4); head.writeUInt16BE(type); head.writeUInt16BE(value.length, 2); return Buffer.concat([head, value, Buffer.alloc((4 - value.length % 4) % 4)]); };
  let realm, nonce;

  async function ask(method, ...attributes) {
    const key = realm && createHash("md5").update(`${username}:${realm}:${credential}`).digest();
    const body = Buffer.concat([...attributes, ...(key ? [attribute(0x0006, Buffer.from(username)), attribute(0x0014, realm), attribute(0x0015, nonce)] : [])]);
    const head = Buffer.alloc(8);
    head.writeUInt16BE(method);
    head.writeUInt16BE(body.length + (key ? 24 : 0), 2);
    head.writeUInt32BE(0x2112A442, 4);
    const message = Buffer.concat([head, randomBytes(12), body]);
    socket.write(key ? Buffer.concat([message, attribute(0x0008, createHmac("sha1", key).update(message).digest())]) : message);
    const limit = Date.now() + 5_000;
    while (received.length < 20 || received.length < 20 + received.readUInt16BE(2)) {
      assert.ok(Date.now() < limit, "o TURN não respondeu");
      await new Promise(resolve => { wake = resolve; setTimeout(resolve, 200); });
    }
    const end = 20 + received.readUInt16BE(2), reply = received.subarray(0, end);
    received = received.subarray(end);
    const found = new Map();
    for (let at = 20; at < end; at += 4 + Math.ceil(reply.readUInt16BE(at + 2) / 4) * 4) found.set(reply.readUInt16BE(at), reply.subarray(at + 4, at + 4 + reply.readUInt16BE(at + 2)));
    [realm, nonce] = [found.get(0x0014) ?? realm, found.get(0x0015) ?? nonce];
    const error = found.get(0x0009);
    return error ? error[2] * 100 + error[3] : 200;
  }
  const allocate = () => ask(0x0003, attribute(0x0019, Buffer.from([17, 0, 0, 0])));
  return {
    /** Pede um retransmissor: a primeira resposta é sempre o desafio 401 com o realm. */
    async open() { assert.equal(await allocate(), 401); return allocate(); },
    /** Pede para falar com um endereço. */
    reach(address) {
      const mask = [0x21, 0x12, 0xA4, 0x42];
      return ask(0x0008, attribute(0x0012, Buffer.from([0, 1, 0x21 ^ 0x1F, 0x12 ^ 0x90, ...address.split(".").map((part, i) => Number(part) ^ mask[i])])));
    },
    close: () => socket.destroy(),
  };
}

test("credencial vencida, falsa ou de outro segredo não abre retransmissor", async () => {
  const answers = [];
  for (const attempt of [credential(3600), credential(-60), { ...credential(3600), credential: "inventada" }, credential(3600, "outro segredo")]) {
    const turn = await client(attempt);
    answers.push(await turn.open());
    turn.close();
  }
  assert.deepEqual(answers, [200, 401, 401, 401]);
});

test("ninguém usa o TURN para alcançar redes internas ou o próprio servidor por dentro", async () => {
  const turn = await client(credential(3600));
  assert.equal(await turn.open(), 200);
  for (const address of ["127.0.0.1", "10.0.0.1", "10.0.2.2", "172.17.0.1", "172.31.255.254", "192.168.0.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "198.18.0.1", "255.255.255.255"]) {
    assert.equal(await turn.reach(address), 403, address);
  }
  assert.equal(await turn.reach("8.8.8.8"), 200, "endereço público");
  turn.close();
});
