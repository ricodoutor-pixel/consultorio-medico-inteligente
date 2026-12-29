import { describe, expect, it, vi } from "vitest";
import { NIGHT_OFF, NightWatch, type NightState } from "@/lib/brisa-night";

const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const REAL = 1_000_000;

/** Uma noite em que o tempo passa como na página: uma olhada na tela a cada 2 segundos. */
function night({ budget = 10, wake = true } = {}) {
  let now = 0;
  let view: string | null = "lista";
  let state: NightState = NIGHT_OFF;
  const world = {
    now: () => now, glance: () => view, differs: (before: string, after: string) => before !== after,
    round: vi.fn(), alarm: vi.fn(), ended: vi.fn(),
  };
  const watch = new NightWatch<string>(world, next => { state = next; });
  watch.start(budget * REAL, wake);
  return {
    watch, world, state: () => state,
    show: (next: string | null) => { view = next; },
    /** `busy`: a Brisa trabalhou esse tempo todo. */
    pass(ms: number, busy = false) {
      for (const end = now + ms; now < end;) {
        now += 2 * SECOND;
        watch.tick(busy);
      }
    },
  };
}
/** A noite com a primeira volta já terminada. */
function rested(options = {}) {
  const n = night(options);
  n.pass(2 * SECOND);
  n.pass(30 * SECOND, true);
  return n;
}

describe("modo noite", () => {
  it("começa por uma volta que proíbe enviar; com a tela parada, a seguinte é só uma hora depois", () => {
    const n = night();
    n.pass(2 * SECOND);
    expect(n.world.round).toHaveBeenCalledTimes(1);
    expect(n.world.round.mock.calls[0][0]).toContain("sem tocar em enviar");
    n.pass(30 * SECOND, true);
    n.pass(50 * MINUTE);
    expect(n.state().rounds).toBe(1);
    n.pass(12 * MINUTE);
    expect(n.state().rounds).toBe(2);
  });

  it("mensagem nova muda a tela: espera quem escreve terminar e vai ver", () => {
    const n = rested();
    n.pass(MINUTE);
    n.show("lista com a Ana");
    n.pass(40 * SECOND);
    expect(n.state().rounds).toBe(1);
    n.pass(10 * SECOND);
    expect(n.state().rounds).toBe(2);
  });

  it("o que ela mesma mudou na tela não conta como novidade", () => {
    const n = night();
    n.pass(2 * SECOND);
    n.show("conversa da Ana");
    n.pass(30 * SECOND, true);
    n.show("lista com rascunho");
    n.pass(10 * MINUTE);
    expect(n.state().rounds).toBe(1);
  });

  it("se a pessoa pega o celular, a noite espera cinco minutos", () => {
    const n = rested();
    n.pass(MINUTE);
    n.watch.person();
    n.show("outra tela");
    n.pass(4 * MINUTE);
    n.show("lista com o Beto");
    n.pass(50 * SECOND);
    expect(n.state().rounds).toBe(1);
    n.pass(20 * SECOND);
    n.show("lista com o Caio");
    n.pass(MINUTE);
    expect(n.state().rounds).toBe(2);
  });

  it("uma volta interrompida pela pessoa recomeça cinco minutos depois do último toque dela", () => {
    const n = night();
    n.pass(2 * SECOND);
    n.watch.person();
    n.pass(4 * MINUTE);
    n.watch.person();
    n.pass(4 * MINUTE);
    expect(n.state().rounds).toBe(1);
    n.pass(2 * MINUTE);
    expect(n.state().rounds).toBe(2);
  });

  it("ninguém confirma nada no lugar da pessoa, e um caso grave não para o resto", () => {
    const { watch } = night();
    expect(watch.away({ kind: "confirm", text: "" })).toBeNull();
    expect(watch.away({ kind: "allow", text: "" })).toBeNull();
    expect(watch.away({ kind: "help", text: "Ana", urgent: true })).toContain("O alarme está tocando");
    expect(watch.away({ kind: "help", text: "Senha" })).toContain("conte no fim");
    expect(watch.away({ kind: "more", text: "" })).toBe("");
  });

  it("para quando gasta o que a pessoa separou, e avisa se ela pediu", () => {
    for (const wake of [true, false]) {
      const n = rested({ wake });
      n.watch.paid(9.99 * REAL);
      n.pass(2 * SECOND);
      expect(n.state().on).toBe(true);
      n.watch.paid(0.01 * REAL);
      expect(n.watch.away({ kind: "more", text: "" })).toBeNull();
      n.pass(2 * SECOND);
      expect(n.state()).toMatchObject({ on: false, spent: 10 * REAL, note: "O valor separado para esta noite acabou." });
      expect(n.world.alarm).toHaveBeenCalledTimes(wake ? 1 : 0);
      expect(n.world.ended).toHaveBeenCalledTimes(1);
    }
  });

  it("falha do servidor: tenta de novo em cinco minutos e, na terceira seguida, para e chama", () => {
    const n = night();
    const fail = () => { expect(n.watch.away({ kind: "error", text: "", code: "brisa_busy" })).toBeNull(); };
    n.pass(2 * SECOND);
    fail();
    n.watch.worked();
    fail();
    n.pass(4 * MINUTE);
    expect(n.state().rounds).toBe(1);
    n.pass(2 * MINUTE);
    expect(n.state().rounds).toBe(2);
    fail();
    expect(n.state().on).toBe(true);
    fail();
    expect(n.state().on).toBe(false);
    expect(n.world.alarm).toHaveBeenCalledWith("O modo noite parou. A Brisa não conseguiu trabalhar.");
  });

  it("sem saldo, para na hora", () => {
    const n = rested();
    n.watch.away({ kind: "error", text: "", code: "no_credit" });
    expect(n.state()).toMatchObject({ on: false, note: "O saldo acabou." });
    expect(n.world.alarm).toHaveBeenCalledTimes(1);
  });

  it("a imagem pode cair por pouco tempo; depois de cinco minutos, chama", () => {
    const n = rested();
    n.show(null);
    n.pass(4 * MINUTE);
    expect(n.state().on).toBe(true);
    n.pass(2 * MINUTE);
    expect(n.state().on).toBe(false);
    expect(n.world.alarm).toHaveBeenCalledTimes(1);
  });

  it("transmissão encerrada pela pessoa não toca; a que caiu sozinha toca; o fim das dez horas, não", () => {
    for (const [reason, rings] of [["phone_stopped", 0], ["computer_stopped", 0], ["time_limit", 0], ["connection_lost", 1], ["screen_off", 1]] as const) {
      const n = rested();
      n.watch.over(reason);
      expect(n.state().on, reason).toBe(false);
      expect(n.world.alarm, reason).toHaveBeenCalledTimes(rings);
      n.watch.over(reason);
      expect(n.world.ended, reason).toHaveBeenCalledTimes(1);
    }
  });

  it("só o que ela faz por conta própria é volta: um pedido da pessoa espera a pessoa", () => {
    const n = night();
    expect(n.watch.working).toBe(false);
    n.pass(2 * SECOND);
    expect(n.watch.working).toBe(true);
    n.watch.person();
    expect(n.watch.working).toBe(false);
  });
});
