import { describe, expect, it } from "vitest";
import {
  computePharmacyCompletion,
  formatCnpj,
  PHARMACY_TERMS_FULL_TEXT,
} from "./pharmacy-onboarding";

describe("pharmacy-onboarding — cadastro em 2 etapas e termo próprio", () => {
  it("inicia em 40% após a Etapa 1 e lista os 5 itens faltantes da Etapa 2", () => {
    const res = computePharmacyCompletion({});
    expect(res.percent).toBe(40);
    expect(res.isComplete).toBe(false);
    expect(res.missing.map((m) => m.key)).toEqual([
      "farmaceutico_crf",
      "alvara_sanitario",
      "foto_fachada",
      "logo_empresa",
      "contrato_social_pdf",
    ]);
  });

  it("chega a 100% quando os 5 itens da Etapa 2 estão preenchidos", () => {
    const res = computePharmacyCompletion({
      farmaceuticoNome: "Dra. Maria Silva",
      crfNumero: "12345",
      anvisaAfe: "7.12345.6",
      kycDocs: {
        foto_fachada: "u/foto_fachada.jpg",
        logo_empresa: "u/logo_empresa.png",
        contrato_social_pdf: "u/contrato_social_pdf.pdf",
      },
    });
    expect(res.percent).toBe(100);
    expect(res.isComplete).toBe(true);
    expect(res.missing).toEqual([]);
  });

  it("termo próprio da farmácia cita LGPD, RDC 327/2019 e RDC 660/2022 e não menciona TCLE nem CFM", () => {
    expect(PHARMACY_TERMS_FULL_TEXT).toMatch(/LGPD/i);
    expect(PHARMACY_TERMS_FULL_TEXT).toMatch(/327\/2019/);
    expect(PHARMACY_TERMS_FULL_TEXT).toMatch(/660\/2022/);
    expect(PHARMACY_TERMS_FULL_TEXT).not.toMatch(/TCLE|CFM|2\.314/i);
  });

  it("formata CNPJ corretamente", () => {
    expect(formatCnpj("30740319000114")).toBe("30.740.319/0001-14");
  });
});
