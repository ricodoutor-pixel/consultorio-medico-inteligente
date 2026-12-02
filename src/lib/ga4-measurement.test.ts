import { describe, expect, it } from "vitest";
import { buildPagamentoAprovadoPayload, paymentKind } from "../../supabase/functions/_shared/ga4-measurement";

describe("GA4 pagamento_aprovado (sem dados pessoais)", () => {
  it("extrai só o tipo do serviço do external_reference", () => {
    expect(paymentKind("orientacao:5b0c1d2e-1111-2222-3333-444455556666:1700000000")).toBe("orientacao");
    expect(paymentKind("plano_premium:abc")).toBe("plano_premium");
    expect(paymentKind("", { module: "saude_verde" })).toBe("saude_verde");
    expect(paymentKind(null)).toBe("outro");
  });

  it("payload tem valor, moeda e tipo, sem e-mail, nome ou CPF", () => {
    const body = buildPagamentoAprovadoPayload("192737461210", 30, "orientacao", 1_700_000_000_000);
    expect(body.events[0].name).toBe("pagamento_aprovado");
    expect(body.events[0].params).toMatchObject({ value: 30, currency: "BRL", tipo_servico: "orientacao", transaction_id: "mp_192737461210" });
    expect(body.client_id).toMatch(/^\d+\.\d+$/);
    expect(JSON.stringify(body)).not.toMatch(/@|cpf|email|nome/i);
  });
});
