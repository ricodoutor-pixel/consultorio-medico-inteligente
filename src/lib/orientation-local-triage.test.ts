import { afterEach, describe, expect, it, vi } from "vitest";
import { localTriagePhase, readLocalTriage, saveLocalTriage, TRIAGE_STORAGE_KEY } from "./orientation-local-triage";

const answers = { red_flags: "nenhum", queixa: "Dificuldade de sono", tempo: "1 a 6 meses", intensidade: "5", medicamentos: "Nenhum" };

afterEach(() => vi.unstubAllGlobals());

describe("Triagem grátis local antes do pagamento", () => {
  it("começa sem exigir pagamento nem respostas", () => {
    expect(localTriagePhase({})).toBe("intro");
    expect(localTriagePhase({ red_flags: "nenhum" })).toBe("triage");
  });
  it("somente triagem completa oferece checkout; expectativa é opcional", () => {
    expect(localTriagePhase(answers)).toBe("checkout");
    expect(localTriagePhase({ ...answers, medicamentos: "" })).toBe("triage");
  });
  it("emergência nunca oferece checkout", () => {
    expect(localTriagePhase({ ...answers, red_flags: "sim_emergencia" })).toBe("emergency");
  });
  it("retoma as respostas pelo sessionStorage sem enviar ao servidor", () => {
    const values = new Map<string, string>();
    vi.stubGlobal("sessionStorage", { getItem: (key: string) => values.get(key), setItem: (key: string, value: string) => values.set(key, value) });
    saveLocalTriage(answers);
    expect(values.has(TRIAGE_STORAGE_KEY)).toBe(true);
    expect(readLocalTriage()).toEqual(answers);
  });
  it("não trava com rascunho inválido ou armazenamento indisponível", () => {
    vi.stubGlobal("sessionStorage", { getItem: () => "not json" });
    expect(readLocalTriage()).toEqual({});
  });
});