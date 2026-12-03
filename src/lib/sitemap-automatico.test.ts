import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CITY_PAGES } from "@/data/cidades";
import { CONDITIONS } from "@/data/condicoes";
import { professionals } from "@/data/professionals";
import { isPublicProfessionalVisible } from "@/lib/public-professional-visibility";

// Sitemap sempre igual às listas aprovadas (Dr. Edilson, 03/12/2026): quem entra na vitrine entra no
// sitemap; quem sai, sai. Se este teste falhar, atualize public/sitemap.xml.
const sitemap = readFileSync("public/sitemap.xml", "utf8");
const has = (path: string) => sitemap.includes(`<loc>https://plantayraiz.com.br${path}</loc>`);

describe("sitemap automático", () => {
  it("tem a lista, as cidades e todas as condições", () => {
    for (const p of ["/profissionais", "/medicos-canabidiol", "/tratamentos"]) expect(has(p), p).toBe(true);
    for (const c of CITY_PAGES) expect(has(`/medicos-canabidiol/${c.slug}`), c.slug).toBe(true);
    for (const k of Object.keys(CONDITIONS)) expect(has(`/tratamentos/${k}`), k).toBe(true);
  });

  it("tem um endereço por profissional visível (sem cartão repetido) e nenhum escondido", () => {
    const seen = new Set<string>();
    for (const p of professionals) {
      const visible = isPublicProfessionalVisible({ id: p.id, name: p.name, crm: p.crm });
      const dup = seen.has(p.name);
      seen.add(p.name);
      expect(has(`/profissionais/${p.id}`), p.id).toBe(visible && !dup);
    }
  });

  it("cidades só com médicos aprovados e visíveis, capitais ou 2+ médicos", () => {
    for (const c of CITY_PAGES) {
      const ok = c.doctorIds.filter((id) => {
        const p = professionals.find((x) => x.id === id);
        return p && isPublicProfessionalVisible({ id: p.id, name: p.name, crm: p.crm });
      });
      expect(ok.length, c.slug).toBe(c.doctorIds.length);
      expect(c.capital || ok.length >= 2, c.slug).toBe(true);
    }
  });
});

import { doctorsForCondition, CONDITION_AREAS } from "@/lib/condition-doctors";
describe("links das páginas de tratamento", () => {
  it("apontam só para cartões que estão no sitemap", () => {
    for (const slug of Object.keys(CONDITION_AREAS)) {
      for (const d of doctorsForCondition(slug)) expect(has(`/profissionais/${d.id}`), `${slug} ${d.id}`).toBe(true);
    }
  });
});
