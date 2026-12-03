import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { professionals } from "@/data/professionals";
import { isPublicProfessionalVisible } from "@/lib/public-professional-visibility";

// Fora da vitrine = fora da divulgação (Dr. Edilson, 03/12/2026): só "aprovado no admin" e visível.
const hidden = professionals.filter((p) => !isPublicProfessionalVisible({ id: p.id, name: p.name, crm: p.crm })).map((p) => p.id);

describe("perfis fora da vitrine não são divulgados", () => {
  it("nenhum sitemap lista perfil fora da vitrine", () => {
    for (const f of ["public/sitemap.xml", "public/sitemap-final.xml"]) {
      const s = readFileSync(f, "utf8");
      for (const id of [...hidden, "mock-olivia", "med-ana-paula", "med-leuma-netta"]) {
        expect(s, `${f} ${id}`).not.toContain(`/profissionais/${id}<`);
      }
    }
  });

  it("o servidor responde 404 de verdade para todos eles", () => {
    const h = readFileSync("public/.htaccess", "utf8");
    const rule = h.match(/RewriteRule \^profissionais\/\(([^)]+)\)\/\?\$ - \[R=404,L\]/);
    expect(rule).toBeTruthy();
    const ids = rule![1].split("|");
    for (const id of hidden) expect(ids, id).toContain(id);
    // E nenhum perfil visível leva 404.
    const visible = professionals.filter((p) => isPublicProfessionalVisible({ id: p.id, name: p.name, crm: p.crm })).map((p) => p.id);
    for (const id of visible) expect(ids, id).not.toContain(id);
  });
});
