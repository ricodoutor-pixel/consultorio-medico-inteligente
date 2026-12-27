import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ControlLine, MAX_TYPED, orderFromPointer, orderFromWheel } from "@/lib/mirror-control";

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

describe("conversa com o porteiro do celular", () => {
  let sent: Record<string, unknown>[];
  let allowed: boolean[];
  let open: boolean;
  let line: ControlLine;
  const TAP = { do: "tap", x: 0.5, y: 0.5 } as const;
  const picture = { width: 576, height: 1280 };
  const authorize = (change = {}) => line.hear({ t: "control", on: true, session: "s", epoch: "e1", tick: 1, geometry: 1, ...picture, ...change });
  const answer = (seq: number, result: string) => line.hear({ t: "ack", seq, result });

  beforeEach(() => {
    vi.useFakeTimers({ now: 1_000_000 });
    sent = [];
    allowed = [];
    open = true;
    line = new ControlLine(message => { if (open) sent.push(message as Record<string, unknown>); return open; }, value => allowed.push(value));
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
    expect(allowed).toEqual([false, true, false]);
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

  it("botão de enviar: a resposta traz o nome dele, e a confirmação o leva de volta", async () => {
    authorize();
    const asked = line.order(TAP, picture);
    line.hear({ t: "ack", seq: 1, result: "ask", label: "Enviar" });
    expect(await asked).toEqual({ ask: "Enviar" });
    void line.order({ ...TAP, sure: "Enviar" }, picture);
    expect(sent[1]).toMatchObject({ seq: 2, do: "tap", sure: "Enviar" });
  });

  it("confirmação reservada ao dedo: a resposta diz qual botão o celular está mostrando", async () => {
    authorize();
    const tapped = line.order(TAP, picture);
    line.hear({ t: "ack", seq: 1, result: "finger", label: "Enviar" });
    expect(await tapped).toEqual({ finger: "Enviar" });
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
    const gate = readFileSync("apps/espelho-android/app/src/controle/java/br/com/plantayraiz/espelho/CommandGate.kt", "utf8");
    for (const word of ["tap", "hold", "again", "sure", "swipe", "type", "key", "go", "x", "y", "toX", "toY", "ms", "text", "to", "seq", "tick", "session", "epoch", "geometry", "control", "on", "width", "height", "ack", "result", "label", "n"]) {
      expect(gate, word).toContain(`"${word}"`);
    }
    expect(gate).toContain(`MAX_TEXT = ${MAX_TYPED}`);
    const answers = gate.match(/enum class Ack \{([\s\S]*?)\n\}/)![1].match(/^ {4}[A-Z]+/gm)!.map(name => name.trim().toLowerCase());
    expect(answers.sort()).toEqual(["ask", "busy", "cancelled", "done", "expired", "failed", "finger", "invalid", "off", "replay", "sensitive", "turned"]);
  });
});
