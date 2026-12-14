import { describe, expect, it } from "vitest";
import {
  buildClinicDailySummary,
  buildPendingPixHelp,
  buildReminder,
  CLINIC_CONFIRM_LINE,
} from "../../supabase/functions/_shared/clinic-booking";

const booking = {
  id: "b1",
  code: "ABC123",
  patient_name: "Maria Souza",
  patient_whatsapp: "11999990000",
  service_name: "Holter 24h",
  kind: "exame",
  scheduled_at: "2026-12-15T13:00:00.000Z",
  partner_clinics: { name: "Clínica Teste", address: "Rua A, 1", city: "Barueri", state: "SP", services: [] },
};

describe("painel das clínicas — acréscimos de 14/12", () => {
  it("lembrete mantém o texto e só ganha a linha de confirmação", () => {
    const text = buildReminder(booking);
    expect(text).toContain("Planta y Raiz: lembrete do seu horário na Clínica Teste");
    expect(text.trim().endsWith(CLINIC_CONFIRM_LINE)).toBe(true);
    expect(text).not.toContain("Holter");
  });

  it("ajuda do Pix é neutra: sem nome do exame, sem nome do paciente e com SAIR", () => {
    const text = buildPendingPixHelp(booking);
    expect(text).toContain("Clínica Teste");
    expect(text).toContain("responda SAIR");
    expect(text).not.toMatch(/Holter|Maria|Souza|99999/);
  });

  it("resumo diário da gestão só com números", () => {
    const text = buildClinicDailySummary("Clínica Teste", {
      scheduled: 5, done: 3, no_show: 1, new_paid: 2, paid_gross: 450, pix_unpaid: 1, tomorrow: 4, tomorrow_confirmed: 2,
    });
    expect(text).toContain("Agendados hoje: 5 · realizados: 3 · faltas: 1");
    expect(text).toContain("R$ 450,00");
    expect(text).toContain("Amanhã: 4 agendados · 2 já confirmaram");
    expect(text).not.toMatch(/Maria|Holter/);
  });
});
