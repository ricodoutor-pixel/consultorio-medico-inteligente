import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn() } }));

import {
  buildEducationPartnerUpdate,
  priceLabel,
  safeHttpsUrl,
  toEducationPartnerDraft,
  toEducationPartners,
  type AdminEducationPartner,
} from "@/lib/education-partners";

const SAVED: AdminEducationPartner = {
  code: "TESTE",
  name: "Instituição Teste",
  partner_type: "instituicao_ensino",
  active: true,
  show_on_education_page: true,
  course_name: "Curso de Teste",
  course_url: "https://exemplo.com/curso?ref=PYR",
  logo_url: "https://exemplo.com/logo.png",
  course_workload: "40 h · online",
  is_free: false,
  commission_note: "10% combinado por e-mail",
  education_clicks: 3,
};

describe("educação continuada", () => {
  it("só aceita links https", () => {
    expect(safeHttpsUrl("https://exemplo.com/curso?ref=PYR")).toBe("https://exemplo.com/curso?ref=PYR");
    expect(safeHttpsUrl("http://exemplo.com")).toBeNull();
    expect(safeHttpsUrl("javascript:alert(1)")).toBeNull();
    expect(safeHttpsUrl("")).toBeNull();
    expect(safeHttpsUrl(null)).toBeNull();
  });

  it("não mostra cartão sem link do curso e não inventa preço", () => {
    const rows = toEducationPartners([
      { code: "TESTE", name: "Instituição Teste", course_name: "Curso", course_url: "https://exemplo.com", is_free: true },
      { code: "SEMLINK", name: "Sem link", course_url: null },
      { code: "INSEGURO", name: "Inseguro", course_url: "http://exemplo.com" },
    ]);
    expect(rows.map((r) => r.code)).toEqual(["TESTE"]);
    expect(priceLabel(rows[0].is_free)).toBe("Gratuito");
    expect(priceLabel(false)).toBe("Pago");
    expect(priceLabel(null)).toBeNull();
  });

  it("resposta inesperada vira lista vazia", () => {
    expect(toEducationPartners({ error: "forbidden" })).toEqual([]);
  });

  it("desligar da página reenvia link, logo, carga horária e observação atuais", () => {
    const draft = { ...toEducationPartnerDraft(SAVED), show: false };
    expect(buildEducationPartnerUpdate("TESTE", draft)).toEqual({
      p_code: "TESTE",
      p_show: false,
      p_name: "Instituição Teste",
      p_course_name: "Curso de Teste",
      p_course_url: "https://exemplo.com/curso?ref=PYR",
      p_logo_url: "https://exemplo.com/logo.png",
      p_course_workload: "40 h · online",
      p_is_free: false,
      p_commission_note: "10% combinado por e-mail",
    });
  });

  it("editar um campo mantém todos os outros valores salvos", () => {
    const draft = { ...toEducationPartnerDraft(SAVED), course_workload: "60 h · híbrido" };
    const params = buildEducationPartnerUpdate("TESTE", draft);
    expect(params.p_course_workload).toBe("60 h · híbrido");
    expect(params.p_show).toBe(true);
    expect(params.p_course_url).toBe(SAVED.course_url);
    expect(params.p_logo_url).toBe(SAVED.logo_url);
    expect(params.p_commission_note).toBe(SAVED.commission_note);
    expect(params.p_is_free).toBe(false);
    // nenhum parâmetro da função fica de fora (faltar um apagaria o valor no banco)
    expect(Object.keys(params).sort()).toEqual([
      "p_code", "p_commission_note", "p_course_name", "p_course_url", "p_course_workload",
      "p_is_free", "p_logo_url", "p_name", "p_show",
    ]);
  });
});
