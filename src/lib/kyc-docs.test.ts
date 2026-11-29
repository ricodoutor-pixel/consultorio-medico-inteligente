import { beforeEach, describe, expect, it, vi } from "vitest";

const { from } = vi.hoisted(() => ({ from: vi.fn() }));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from },
}));

import { loadDoctorSignatureImageUrl } from "./kyc-docs";

function queryReturning(data: unknown) {
  const query = {
    select: () => query,
    eq: () => query,
    maybeSingle: async () => ({ data, error: null }),
  };
  return query;
}

function mockSignatureRows(signatureUrl: string | null) {
  from.mockImplementation((table: string) => queryReturning(
    table === "doctor_kyc_documents" ? null : { signature_url: signatureUrl },
  ));
}

describe("imagem de assinatura do médico", () => {
  beforeEach(() => from.mockReset());

  it("usa a imagem do cadastro quando não há documento KYC de assinatura", async () => {
    mockSignatureRows("https://cdn.example.test/assinatura.png?token=abc");
    await expect(loadDoctorSignatureImageUrl("doctor-user")).resolves.toBe(
      "https://cdn.example.test/assinatura.png?token=abc",
    );
  });

  it("aceita a assinatura desenhada e salva como imagem incorporada", async () => {
    mockSignatureRows("data:image/png;base64,assinatura");
    await expect(loadDoctorSignatureImageUrl("doctor-user")).resolves.toBe(
      "data:image/png;base64,assinatura",
    );
  });

  it("não transforma certificado ou PDF em carimbo visual", async () => {
    mockSignatureRows("doctor-user/certificado.pdf");
    await expect(loadDoctorSignatureImageUrl("doctor-user")).resolves.toBeNull();
  });
});
