import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ControlLine, MAX_TYPED, OrderLine, orderFromPointer, orderFromWheel, typedParts, type Order, type OrderResult, type PhoneNews } from "@/lib/mirror-control";

describe("do mouse ao comando", () => {
  // Janela de 640 x 640 afastada do canto da página.
  const box = { left: 100, top: 50, width: 640, height: 640 };
  const upright = { width: 576, height: 1280 };
  const lying = { width: 1280, height: 576 };
  const at = (x: number, y: number, time = 0) => ({ x: box.left + x, y: box.top + y, at: time });

  it("o toque cai no ponto da imagem que a pessoa clicou, em pé e deitada", () => {
    // Em pé, a imagem ocupa 288 pixels no meio da janela: de 176 a 464.
    expect(orderFromPointer(at(320, 320), at(320, 320), box, upright)).toEqual({ do: "tap", x: 0.5, y: 0.5 });
    expect(orderFromPointer(at(248, 160), at(250, 161), box, upright)).toEqual({ do: "tap", x: 0.25, y: 0.25 });
    expect(orderFromPointer(at(160, 248), at(160, 248), box, lying)).toEqual({ do: "tap", x: 0.25, y: 0.25 });
  });

  it("clicar nas faixas pretas não é comando", () => {
    expect(orderFromPointer(at(170, 320), at(170, 320), box, upright)).toBeNull();
    expect(orderFromPointer(at(470, 320), at(320, 320), box, upright)).toBeNull();
    expect(orderFromPointer(at(320, 170), at(320, 170), box, lying)).toBeNull();
  });

  it("arrastar vira deslize, que termina no máximo na borda e dura o que o celular aceita", () => {
    expect(orderFromPointer(at(320, 480), at(320, 160, 300), box, upright)).toEqual({ do: "swipe", x: 0.5, y: 0.75, toX: 0.5, toY: 0.25, ms: 300 });
    expect(orderFromPointer(at(320, 320), at(639, 320, 5), box, upright)).toMatchObject({ do: "swipe", toX: 1, ms: 80 });
    expect(orderFromPointer(at(320, 320), at(320, 0, 9_000), box, upright)).toMatchObject({ do: "swipe", toY: 0, ms: 1_000 });
  });

  it("segurar o clique parado é toque longo", () => {
    expect(orderFromPointer(at(320, 320), at(321, 322, 700), box, upright)).toEqual({ do: "tap", x: 0.5, y: 0.5, hold: true });
  });

  it("o segundo clique de um clique duplo vai marcado, para o celular não tocar no que o primeiro abriu", () => {
    expect(orderFromPointer(at(320, 320), at(320, 320), box, upright, true)).toEqual({ do: "tap", x: 0.5, y: 0.5, again: true });
    expect(orderFromPointer(at(320, 480), at(320, 160, 300), box, upright, true)).not.toHaveProperty("again");
  });

  it("a rodinha rola o que está debaixo do mouse, sem tocar nas bordas, que são do Android", () => {
    // 128 dos 640 pixels de altura: um quinto da tela.
    expect(orderFromWheel(at(320, 320), { x: 0, y: 128 }, box, upright)).toEqual({ do: "swipe", x: 0.5, y: 0.5, toX: 0.5, toY: expect.closeTo(0.3), ms: 200 });
    expect(orderFromWheel(at(320, 320), { x: 0, y: -128 }, box, upright)).toMatchObject({ toY: expect.closeTo(0.7) });
    expect(orderFromWheel(at(180, 636), { x: 0, y: 5_000 }, box, upright)).toEqual({ do: "swipe", x: 0.1, y: 0.8, toX: 0.1, toY: 0.1, ms: 200 });
    expect(orderFromWheel(at(20, 320), { x: 0, y: 128 }, box, upright)).toBeNull();
  });
});

describe("texto para o celular", () => {
  it("vai em partes que ele aceita, sem cortar um emoji ao meio e sem perder nada", () => {
    expect(typedParts("Olá, Maria")).toEqual(["Olá, Maria"]);
    const long = `${"a".repeat(MAX_TYPED - 1)}😀${"ação ".repeat(200)}`;
    const parts = typedParts(long);
    expect(parts.join("")).toBe(long);
    expect(parts[0]).toHaveLength(MAX_TYPED - 1);
    expect(Math.max(...parts.map(part => part.length))).toBeLessThanOrEqual(MAX_TYPED);
    // Meio emoji faria isto falhar.
    expect(() => parts.map(encodeURIComponent)).not.toThrow();
  });

  it("quebra de linha continua sendo uma, tabulação vira espaço e o que ele recusaria sai", () => {
    expect(typedParts("um\r\ndois\rtrês\n\nquatro\tcinco\u0000\u0085")).toEqual(["um\ndois\ntrês\n\nquatro cinco"]);
    expect(typedParts("")).toEqual([]);
    expect(typedParts("\u0007")).toEqual([]);
  });
});

describe("fila de saída", () => {
  let ran: [Order, boolean][];
  let answers: ((result: OrderResult) => void)[];
  let line: OrderLine;
  const type = (text: string) => line.push({ do: "type", text }, undefined, true);
  const orders = () => ran.map(([order]) => (order.do === "type" ? order.text : order.do === "key" ? order.key : order.do));
  const reply = async (result: OrderResult = "done") => { answers.shift()!(result); await vi.advanceTimersByTimeAsync(0); };

  beforeEach(() => {
    vi.useFakeTimers({ now: 1_000_000 });
    ran = [];
    answers = [];
    line = new OrderLine((order, _picture, _quiet, late) => {
      ran.push([order, late]);
      return late ? Promise.resolve<OrderResult>("expired") : new Promise(resolve => { answers.push(resolve); });
    });
  });
  afterEach(() => vi.useRealTimers());

  it("clicar em enviar espera as letras que ainda não chegaram, e elas vão juntas", async () => {
    for (const letter of "Olá!") void type(letter);
    const tap = line.push({ do: "tap", x: 0.9, y: 0.9 });
    void type("depois");
    expect(orders()).toEqual(["O"]);
    await reply();
    expect(orders()).toEqual(["O", "lá!"]);
    await reply();
    await reply();
    expect(orders()).toEqual(["O", "lá!", "tap", "depois"]);
    expect(await tap).toBe("done");
  });

  it("letra que não entrou leva junto as seguintes, mas não o clique", async () => {
    const [first, second] = [type("a"), type("b")];
    const erase = line.push({ do: "key", key: "erase" }, undefined, true);
    const tap = line.push({ do: "tap", x: 0.5, y: 0.5 });
    await reply("sensitive");
    expect(await Promise.all([first, second, erase])).toEqual(["sensitive", "cancelled", "cancelled"]);
    expect(orders()).toEqual(["a", "tap"]);
    await reply();
    expect(await tap).toBe("done");
  });

  it("um clique que esperou demais não vale para a tela de agora; o texto continua valendo", async () => {
    void type("a");
    const tap = line.push({ do: "tap", x: 0.5, y: 0.5 });
    void line.push({ do: "type", text: "b" });
    await vi.advanceTimersByTimeAsync(3_500);
    await reply();
    expect(ran.map(([, late]) => late)).toEqual([false, true, false]);
    expect(await tap).toBe("expired");
  });

  it("apagar segurado não acumula, e desligar os comandos descarta o que esperava", async () => {
    const held = Array.from({ length: 20 }, () => line.push({ do: "key", key: "erase" }, undefined, true));
    line.clear();
    await reply();
    const results = await Promise.all(held);
    expect(["done", "cancelled", "busy"].map(kind => results.filter(result => result === kind).length)).toEqual([1, 8, 11]);
    expect(ran).toHaveLength(1);
  });
});

describe("conversa com o porteiro do celular", () => {
  let sent: Record<string, unknown>[];
  let news: PhoneNews[];
  let open: boolean;
  let line: ControlLine;
  const TAP = { do: "tap", x: 0.5, y: 0.5 } as const;
  const picture = { width: 576, height: 1280 };
  const authorize = (change = {}) => line.hear({ t: "control", on: true, session: "s", epoch: "e1", tick: 1, geometry: 1, ...picture, ...change });
  const answer = (seq: number, result: string) => line.hear({ t: "ack", seq, result });

  beforeEach(() => {
    vi.useFakeTimers({ now: 1_000_000 });
    sent = [];
    news = [];
    open = true;
    line = new ControlLine(message => { if (open) sent.push(message as Record<string, unknown>); return open; }, change => news.push(change));
  });
  afterEach(() => vi.useRealTimers());

  it("sem a chave ligada no celular, nada sai daqui", async () => {
    // O aplicativo que aceita comandos se apresenta assim, antes de a pessoa ligar a chave.
    line.hear({ t: "control", on: false });
    expect(await line.order(TAP, picture)).toBe("off");
    authorize();
    line.hear({ t: "control", on: false });
    expect(await line.order(TAP, picture)).toBe("off");
    expect(sent).toEqual([]);
    expect(news.map(change => change.control)).toEqual([false, true, false]);
  });

  it("o campo selecionado no celular aparece aqui; o de senha, só que existe; e desligar a chave o apaga", () => {
    const field = (change: object) => line.hear({ t: "field", on: true, hint: "Mensagem", lines: true, secret: false, text: "Olá", more: false, ...change });
    field({});
    expect(news, "sem a chave ligada, não vale").toEqual([]);
    authorize();
    field({});
    field({ secret: true, text: undefined, hint: "Senha", lines: false });
    line.hear({ t: "field", on: false });
    line.hear({ t: "control", on: false });
    expect(news.slice(1)).toEqual([
      { field: { hint: "Mensagem", text: "Olá", more: false, lines: true, secret: false } },
      { field: { hint: "Senha", text: "", more: false, lines: false, secret: true } },
      { field: null },
      { control: false, field: undefined },
    ]);
  });

  it("cada comando leva a sessão, a autorização, um número novo e o último segundo contado pelo celular", async () => {
    authorize();
    const first = line.order(TAP, picture);
    line.hear({ t: "tick", n: 7 });
    const second = line.order({ do: "go", to: "back" });
    expect(sent).toEqual([
      { t: "cmd", session: "s", epoch: "e1", geometry: 1, seq: 1, tick: 1, do: "tap", x: 0.5, y: 0.5 },
      { t: "cmd", session: "s", epoch: "e1", geometry: 1, seq: 2, tick: 7, do: "go", to: "back" },
    ]);
    // Cada resposta vai para o seu comando, em qualquer ordem.
    answer(2, "done");
    answer(1, "sensitive");
    expect([await first, await second]).toEqual(["sensitive", "done"]);
  });

  it("botão de enviar: a pergunta traz o aplicativo, o contato e o texto, e a resposta leva o bilhete dela", async () => {
    authorize();
    const asked = line.order(TAP, picture);
    const question = { kind: "send", label: "Enviar", app: "WhatsApp Business", title: "Maria", chat: true, text: "Olá", more: false, sure: "bilhete" };
    line.hear({ t: "ack", seq: 1, result: "ask", ...question });
    expect(await asked).toEqual({ ask: question });
    void line.order({ ...TAP, sure: "bilhete" }, picture);
    expect(sent[1]).toMatchObject({ seq: 2, do: "tap", sure: "bilhete" });
  });

  it("o aplicativo da versão anterior só diz o nome do botão, e é por ele que reconhece a resposta", async () => {
    authorize();
    const asked = line.order(TAP, picture);
    line.hear({ t: "ack", seq: 1, result: "ask", label: "Enviar" });
    expect(await asked).toEqual({ ask: { kind: "change", label: "Enviar", app: "", title: "", chat: false, text: "", more: false, sure: "Enviar" } });
  });

  it("confirmação reservada ao dedo: a resposta diz qual botão o celular está mostrando", async () => {
    authorize();
    const tapped = line.order(TAP, picture);
    line.hear({ t: "ack", seq: 1, result: "finger", label: "Enviar" });
    expect(await tapped).toEqual({ finger: "Enviar" });
  });

  it("o que cobrir na imagem para a Brisa: sem uma resposta clara, nada é mostrado", async () => {
    authorize();
    const look = (answer: object) => {
      const looked = line.order({ do: "look" });
      line.hear({ t: "ack", seq: sent.at(-1)!.seq, ...answer });
      return looked;
    };
    expect(await look({ result: "done", cover: [] })).toEqual({ cover: [] });
    expect(await look({ result: "done", cover: [[0, 0.5, 1, 0.1]] })).toEqual({ cover: [[0, 0.5, 1, 0.1]] });
    expect(await look({ result: "sensitive" })).toBe("sensitive");
    for (const cover of [null, "tudo", [1], [[0, 0, 1]], [[0, 0, 1, "1"]], [[0, -0.5, 1, 1]], [[0, 0, 1, 7]]]) expect(await look({ result: "done", cover }), JSON.stringify(cover)).toBe("failed");
  });

  it("o celular conta quando a pessoa o pega na mão, e só com a autorização de agora", () => {
    line.hear({ t: "person" });
    expect(news.at(-1)?.touched).toBeUndefined();
    authorize();
    line.hear({ t: "person" });
    expect(news.at(-1)).toEqual({ touched: Date.now() });
  });

  it("celular que não responde: a pessoa fica sabendo que não há confirmação, e a resposta atrasada não vale para outro", async () => {
    authorize();
    const lost = line.order(TAP, picture);
    await vi.advanceTimersByTimeAsync(8_000);
    expect(await lost).toBe("silent");
    const next = line.order(TAP, picture);
    answer(1, "done");
    answer(2, "expired");
    expect(await next).toBe("expired");
  });

  it("girou: o clique feito sobre a imagem de antes não sai, e o botão Voltar sai", async () => {
    authorize();
    authorize({ geometry: 2, width: 1280, height: 576 });
    expect(await line.order(TAP, { width: 1280, height: 576 })).toBe("turned");
    void line.order({ do: "go", to: "back" });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await line.order(TAP, picture)).toBe("turned");
    void line.order(TAP, { width: 1280, height: 576 });
    expect(sent.map(message => [message.do, message.geometry])).toEqual([["go", 2], ["tap", 2]]);
  });

  it("desligar a chave cancela o que esperava resposta; ligar de novo é outra autorização", async () => {
    authorize();
    const pending = [line.order(TAP, picture), line.order({ do: "type", text: "oi" })];
    line.hear({ t: "control", on: false });
    expect(await Promise.all(pending)).toEqual(["cancelled", "cancelled"]);
    authorize({ epoch: "e2" });
    void line.order(TAP, picture);
    expect(sent[2]).toMatchObject({ epoch: "e2", seq: 3 });
  });

  it("canal fechado: o comando não fica esperando para sair depois", async () => {
    authorize();
    open = false;
    expect(await line.order(TAP, picture)).toBe("failed");
  });

  it("fala a mesma língua do aplicativo", () => {
    const app = "apps/espelho-android/app/src/controle/java/br/com/plantayraiz/espelho/";
    const gate = readFileSync(`${app}CommandGate.kt`, "utf8");
    for (const word of ["tap", "hold", "twice", "again", "sure", "into", "kind", "app", "title", "chat", "more", "field", "hint", "lines", "secret", "swipe", "type", "key", "go", "open", "look", "cover", "alarm", "night", "person", "x", "y", "toX", "toY", "ms", "text", "to", "seq", "tick", "session", "epoch", "geometry", "control", "on", "width", "height", "ack", "result", "label", "n"]) {
      expect(gate, word).toContain(`"${word}"`);
    }
    expect(gate).toContain(`MAX_TEXT = ${MAX_TYPED}`);
    const answers = gate.match(/enum class Ack \{([\s\S]*?)\n\}/)![1].match(/^ {4}[A-Z]+/gm)!.map(name => name.trim().toLowerCase());
    expect(answers.sort()).toEqual(["ask", "busy", "button", "cancelled", "done", "expired", "failed", "finger", "invalid", "noapp", "off", "oneline", "replay", "sensitive", "turned"]);

    // Teclas, lugares, modos de escrever e tipos de pergunta: as mesmas palavras dos dois lados.
    const page = readFileSync("src/lib/mirror-control.ts", "utf8");
    const there = (name: string, code = gate) => code.match(new RegExp(`enum class ${name} \\{ ([A-Z, ]+) \\}`))![1].toLowerCase().split(", ").sort();
    const here = (name: string) => page.match(new RegExp(`\\b${name}\\??: ("[a-z" |]+")`))![1].match(/[a-z]+/g)!.sort();
    expect(here("key")).toEqual(there("Key"));
    expect(here("to")).toEqual(there("Place"));
    expect([...here("into"), "cursor"].sort()).toEqual(there("Into"));
    expect(here("kind")).toEqual(there("Kind", readFileSync(`${app}Question.kt`, "utf8")));
  });
});
