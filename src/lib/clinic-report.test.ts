import { describe, expect, it } from "vitest";
import { buildClinicReport, mondayOf, parseReportRequest } from "./clinic-report";

const T = "2026-12-10"; // quinta-feira
describe("relatório da clínica", () => {
  it("entende o período pedido", () => {
    expect(parseReportRequest("Relatório de hoje", T)).toMatchObject({ from: T, to: T });
    expect(parseReportRequest("como foi ontem?", T)).toMatchObject({ from: "2026-12-09", to: "2026-12-09" });
    expect(parseReportRequest("agenda da semana", T)).toMatchObject({ from: "2026-12-07", to: "2026-12-13" });
    expect(parseReportRequest("semana passada", T)).toMatchObject({ from: "2026-11-30", to: "2026-12-06" });
    expect(parseReportRequest("mês passado", T)).toMatchObject({ from: "2026-11-01", to: "2026-11-30" });
    expect(parseReportRequest("mês que vem", T)).toMatchObject({ from: "2027-01-01", to: "2027-01-31" });
    expect(parseReportRequest("quanto recebemos?", T)).toMatchObject({ from: "2026-12-01", to: "2026-12-31" });
    expect(parseReportRequest("últimos 30 dias", T)).toMatchObject({ from: "2026-11-11", to: T });
    expect(parseReportRequest("desempenho", "2027-02-10")).toMatchObject({ to: "2027-02-28" });
    expect(mondayOf("2026-12-13")).toBe("2026-12-07");
  });
  it("não responde o que não é desempenho", () => {
    expect(parseReportRequest("qual remédio para dor?", T)).toBeNull();
    expect(parseReportRequest("oi", T)).toBeNull();
  });
  it("escreve só números do banco", () => {
    const p = { label: "hoje", from: T, to: T };
    const zero = { agendados: 0, pagos: 0, sem_pagamento: 0, realizados: 0, faltas: 0, cancelados: 0, recebido: 0, servicos: [] };
    expect(buildClinicReport("1Cor", p, zero)).toContain("Nenhum agendamento");
    const t = buildClinicReport("1Cor", p, { ...zero, agendados: 3, pagos: 2, recebido: 350, servicos: [{ nome: "Holter 24h", total: 2 }] });
    expect(t).toContain("350");
    expect(t).toContain("Holter 24h: 2");
  });
});
