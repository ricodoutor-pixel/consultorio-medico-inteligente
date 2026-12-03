import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Dr. Edilson, 03/12/2026: o paciente paga exatamente o valor anunciado; os 7% saem só do repasse ao médico.
describe("paciente paga o valor anunciado", () => {
  it("a tela /pagamento não soma taxa ao total do paciente", () => {
    const s = readFileSync("src/pages/ConsultationPayment.tsx", "utf8");
    expect(s).not.toMatch(/basePrice \+ commission/);
    expect(s).not.toMatch(/Taxa administrativa \(7%\)/);
    expect(s).toMatch(/const total = basePrice;/);
    expect(s).toMatch(/descontada do repasse ao médico/);
  });

  it("o servidor cobra o valor da tabela e desconta a taxa do médico", () => {
    const mp = readFileSync("supabase/functions/mp-checkout/index.ts", "utf8");
    expect(mp).toMatch(/marketplaceFee = round2\(amount \* FEE_TELEMEDICINE\)/);
    expect(mp).toMatch(/transaction_amount: Number\(amount\.toFixed\(2\)\)/);
    expect(mp).not.toMatch(/amount \* 1\.07|amount \+ marketplaceFee/);
  });
});
