import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CONTENT_PAGES } from "@/lib/content-pages";
import { routeSEOMap } from "@/lib/seo-config";

const text = (p: (typeof CONTENT_PAGES)[number]) =>
  [p.h1, ...p.blocks.flatMap((b) => ("items" in b ? b.items : [b.text]))].join(" ").replace(/ /g, " ");

describe("páginas de conteúdo aprovadas", () => {
  it("seguem CFM/Anvisa: sem cura, garantido, antes/depois, renda ou 'taxa zero'", () => {
    for (const p of CONTENT_PAGES) {
      expect(text(p), p.path).not.toMatch(/\bcura|garantid|antes e depois|antes\/depois|taxa zero|ganhe|renda extra/i);
    }
  });

  it("usam os preços oficiais e chamam a Orientação de 'início do cuidado'", () => {
    const all = CONTENT_PAGES.map(text).join(" ");
    expect(all).toContain("R$ 100");
    expect(all).toContain("R$ 150");
    expect(all).toContain("R$ 90");
    expect(all).toContain("R$ 30");
    expect(all).toContain("R$ 99/mês");
    expect(all).toContain("7% de cada consulta");
    expect(all).toMatch(/apenas o início do cuidado/);
    expect(all).not.toMatch(/Orientação Técnica[^.]*é uma consulta/i);
  });

  it("têm título/descrição únicos, estão no sitemap e no rodapé", () => {
    const sitemap = readFileSync("public/sitemap.xml", "utf8");
    const footer = readFileSync("src/components/Footer.tsx", "utf8");
    const titles = new Set(Object.values(routeSEOMap).map((s) => s.title));
    expect(titles.size).toBe(Object.keys(routeSEOMap).length);
    for (const p of CONTENT_PAGES) {
      const seo = routeSEOMap[p.path];
      expect(seo, p.path).toBeTruthy();
      expect(seo.title.length).toBeLessThanOrEqual(60);
      expect(sitemap).toContain(`https://plantayraiz.com.br${p.path}</loc>`);
      expect(footer).toContain(`to="${p.path}"`);
    }
    expect(routeSEOMap["/receita-cannabis-medicinal"].title).toMatch(/Como Funciona/);
  });
});
