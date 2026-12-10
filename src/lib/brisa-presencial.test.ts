import { describe, expect, it } from "vitest";
import { quickResponse } from "../../supabase/functions/_shared/brisa-response-policy.mjs";

const ask = (question: string, extra = {}) => (quickResponse as any)({ question, senderName: "Maria", role: "patient", ...extra });

describe("Brisa no WhatsApp: rede presencial", () => {
  it.each(["Vocês atendem presencial?", "tem consulta em Barueri?", "quanto custa a consulta presencial", "onde fica a 1Cor", "faz exame em Alphaville?"])("leva à página da clínica: %s", (q) => {
    const r = ask(q);
    expect(r.model).toBe("presencial");
    expect(r.answer).toContain("/presencial/1cor-umcor-barueri-alphaville");
    expect(r.answer).not.toMatch(/Dr\.|receita|especialista/i);
  });
  it("orienta clínica interessada e recepção", () => {
    expect(ask("quero cadastrar minha clínica").model).toBe("clinic-partner");
    expect(ask("preciso do relatório da clínica").model).toBe("clinic-report");
    expect(ask("preciso do relatório da clínica").answer).toContain("/clinica/painel");
  });
  it("emergência e saída continuam na frente; contato frio e assuntos comuns não mudam", () => {
    expect(ask("estou com infarto, atendem presencial?").model).toBe("safety-emergency");
    expect(ask("sair").model).toBe("opt-out");
    expect(ask("consulta presencial", { isColdContact: true })?.model).not.toBe("presencial");
    expect(ask("moro em Barueri")).toBeNull();
    expect(ask("quero uma consulta por vídeo")).toBeNull();
  });
});
