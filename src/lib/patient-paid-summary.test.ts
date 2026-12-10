import { describe, expect, it } from "vitest";
import { patientPaidSummary } from "./patient-paid-summary";
describe("painel do paciente — pagamentos reais", () => {
  it("conta a orientação OT-4AD87DAE e seus R$30 mesmo sem consulta", () => {
    expect(patientPaidSummary([{ id: "4ad87dae-df8a-4224-9a48-310b46e64497", status: "approved", amount: 30, mp_payment_id: "194394535936" }], []))
      .toEqual({ orientations: 1, totalSpent: 30 });
  });
  it("não soma Pix pendente nem consulta não paga", () => {
    expect(patientPaidSummary([{ id: "pending", status: "pending", amount: 30, mp_payment_id: "pending" }], [{ id: "appt", payment_status: "pending", amount: 150 }]))
      .toEqual({ orientations: 0, totalSpent: 0 });
  });
  it("soma consultas pagas sem contar duas vezes o mesmo pagamento", () => {
    expect(patientPaidSummary([{ id: "ot", status: "approved", amount: 30, mp_payment_id: "mp1" }], [{ id: "legacy", payment_status: "paid", amount: 30, payment_id: "mp1" }, { id: "video", payment_status: "paid", amount: 150 }]))
      .toEqual({ orientations: 1, totalSpent: 180 });
  });
});
