import { describe, expect, it } from "vitest";
import { buildAgentPrompt, buildDailyReport, clinicLink, decideReply, safeAnswer } from "../../supabase/functions/_shared/clinic-agent-reply";

const clinic = {
  name: "1Cor", slug: "1cor-umcor-barueri-alphaville", address: "Av. X, 616", city: "Barueri", state: "SP", landmark: "Ao lado da estação",
  opening_hours: "8h30 às 18h", consultation_hours: "10h às 17h", closed_from: "2026-12-21", closed_until: "2027-01-04",
  services: [{ name: "Consulta", price: 450, from: "2027-01-05" }, { name: "Vacinas" }],
};
const kind = (t: string) => decideReply(t, { clinic }).kind;

describe("agente da clínica", () => {
  it("segurança vem antes da IA", () => {
    expect(kind("estou com dor no peito, quanto custa?")).toBe("emergency");
    expect(kind("SAIR")).toBe("opt_out");
    expect(kind("quero falar com atendente")).toBe("handoff");
    expect(kind("qual a dose de cbd?")).toBe("boundary");
    expect(kind("")).toBe("silent");
    expect(decideReply("", { clinic, isAudio: true }).kind).toBe("audio");
  });
  it("perguntas comuns vão para a IA com os dados oficiais", () => {
    expect(kind("quanto custa a consulta?")).toBe("ai");
    expect(kind("qual o endereço?")).toBe("ai");
    const p = buildAgentPrompt({ agent_name: "Clara", system_instructions: "Chegar 15 min antes" }, clinic);
    for (const x of ["Clara", "R$ 450", "05/01/2027", "Chegar 15 min antes", clinicLink(clinic)]) expect(p).toContain(x);
  });
  it("barra resposta insegura", () => {
    expect(safeAnswer("Tome 10 mg à noite", clinic)).toBeNull();
    expect(safeAnswer("Sou médica da clínica", clinic)).toBeNull();
    expect(safeAnswer("Pague em https://golpe.com", clinic)).toBeNull();
    expect(safeAnswer(`Agende: ${clinicLink(clinic)}.`, clinic)).toContain("Agende");
  });
  it("relatório por WhatsApp só tem totais", () => {
    const t = buildDailyReport("1Cor", "hoje", { agendados: 2, pagos: 1, realizados: 1, faltas: 0, recebido: 175 }, 4, 3);
    expect(t).toContain("R$ 175,00");
    expect(t).not.toMatch(/paciente:/i);
  });
});
