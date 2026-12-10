import { describe, expect, it } from "vitest";
import { financeTotals } from "@/components/presencial/ClinicFinance";

const row = (situation: string, gross: number, clinic_amount: number | null) => ({ code: situation, service_name: "ECG", paid_at: "2026-12-10T12:00:00Z", gross, clinic_amount, situation });

describe("financeiro da clínica", () => {
  it("soma a parte da clínica e ignora devoluções e conflitos", () => {
    expect(financeTotals([row("aguardando", 75, 45), row("a_repassar", 450, 90), row("repassado", 175, 105), row("devolvido", 450, 90), row("remarcar", 75, 45), row("aguardando", 450, null), row("na_clinica", 75, 45)]))
      .toEqual({ received: 1150, atClinic: 75, waiting: 45, due: 90, paid: 105 });
  });
});
