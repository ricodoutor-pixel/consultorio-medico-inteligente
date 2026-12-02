import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { professionals } from "@/data/professionals";
import { localBusinessSchema, organizationSchema } from "@/lib/schema-org";
import { DEMO_RATINGS } from "@/lib/demo-ratings";

describe("avaliações de demonstração (marcadas, nunca publicadas)", () => {
  it("cadastro-base não expõe nota nem avaliação de demonstração", () => {
    for (const p of professionals) {
      expect(p.rating, p.name).toBeNull();
      expect(p.reviews, p.name).toEqual([]);
    }
  });

  it("guarda as notas de demonstração sem apagar", () => {
    const marked = professionals.filter((p) => p.ratingIsDemo);
    expect(marked.length).toBeGreaterThan(0);
    expect(marked.every((p) => p.demoRating != null || (p.demoReviews?.length ?? 0) > 0)).toBe(true);
    expect(DEMO_RATINGS.every((r) => r.isDemo)).toBe(true);
  });

  it("dados estruturados do Google não trazem aggregateRating/review fixos", () => {
    const json = JSON.stringify([localBusinessSchema.data, organizationSchema.data]);
    expect(json).not.toMatch(/aggregateRating|"review"/);
    const html = readFileSync("index.html", "utf8");
    expect(html).not.toMatch(/aggregateRating/);
    for (const f of ["src/pages/TratamentoDorCronica.tsx", "src/pages/TratamentoAnsiedadeSaudeMental.tsx", "src/pages/Agendamento.tsx"]) {
      const src = readFileSync(f, "utf8");
      expect(src, f).not.toMatch(/aggregateRating|rating \|\| 5/);
    }
  });
});
