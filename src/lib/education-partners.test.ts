import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn() } }));

import { priceLabel, safeHttpsUrl, toEducationPartners } from "@/lib/education-partners";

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
});
