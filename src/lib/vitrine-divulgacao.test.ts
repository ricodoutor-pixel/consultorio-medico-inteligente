import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { professionals } from "@/data/professionals";
import { isPublicProfessionalVisible } from "@/lib/public-professional-visibility";

// Fora da vitrine = fora da divulgação (Dr. Edilson, 03/12/2026): só "aprovado no admin" e visível.
const hidden = professionals.filter((p) => !isPublicProfessionalVisible({ id: p.id, name: p.name, crm: p.crm })).map((p) => p.id);
const visible = professionals.filter((p) => isPublicProfessionalVisible({ id: p.id, name: p.name, crm: p.crm })).map((p) => p.id);
const htaccess = readFileSync("public/.htaccess", "utf8");
const nginx = readFileSync("nginx.conf", "utf8");
const ruleIds = (flag: string) =>
  [...htaccess.matchAll(/RewriteRule \^profissionais\/(?:\(([^)]+)\)|([a-z0-9-]+))\/\?\$ (\S+) \[([^\]]+)\]/g)]
    .filter((m) => m[4].includes(flag))
    .flatMap((m) => (m[1] ? m[1].split("|") : [m[2]]));
const nginxRuleIds = (status: string) =>
  [...nginx.matchAll(/location ~\* \^\/profissionais\/\(([^)]+)\)\/\?\$ \{\s*return (\d+)(?: |;)/g)]
    .filter((m) => m[2] === status)
    .flatMap((m) => m[1].split("|"));

describe("perfis fora da vitrine não são divulgados", () => {
  it("nenhum sitemap lista perfil fora da vitrine", () => {
    for (const f of ["public/sitemap.xml", "public/sitemap-final.xml"]) {
      const s = readFileSync(f, "utf8");
      for (const id of [...hidden, "mock-olivia", "med-ana-paula", "med-leuma-netta", "med-0"]) {
        expect(s, `${f} ${id}`).not.toContain(`/profissionais/${id}<`);
      }
    }
  });

  it("retirados com página no Google: 301 para a lista com aviso; Dr. Edilson para a Orientação", () => {
    expect(htaccess).toMatch(/\/profissionais\?aviso=indisponivel \[R=301,L\]/);
    for (const id of ["med-victor-fonseca", "med-gustavo-nobre", "mock-olivia", "med-olivia-zimeri", "med-ana-paula", "med-leuma-netta", "med-0"]) {
      expect(ruleIds("R=301"), id).toContain(id);
    }
    expect(nginxRuleIds("301")).toContain("med-olivia-zimeri");
    expect(nginxRuleIds("301")).toContain("mock-olivia");
    expect(nginx).toContain("location ~* ^/profissionais/med-0/?$");
    expect(nginx).toContain("location ~* ^/profissionais/(mock-suelen)");
    expect(htaccess).toMatch(/RewriteRule \^profissionais\/med-0\/\?\$ \/orientacao-tecnica \[R=301,L\]/);
  });

  it("todo perfil fora da vitrine dá 404 ou 301; nenhum visível é afetado", () => {
    const blocked = [...ruleIds("R=404"), ...ruleIds("R=301"), ...ruleIds("R=302")];
    for (const id of hidden) expect(blocked, id).toContain(id);
    for (const id of visible) expect(blocked, id).not.toContain(id);
    const nginxBlocked = [...nginxRuleIds("301"), ...nginxRuleIds("302"), ...nginxRuleIds("404"), "med-0"];
    for (const id of hidden) expect(nginxBlocked, `nginx ${id}`).toContain(id);
    for (const id of visible) expect(nginxBlocked, `nginx ${id}`).not.toContain(id);
  });

  it("a lista mostra o aviso de profissional indisponível", () => {
    expect(readFileSync("src/pages/Profissionais.tsx", "utf8")).toContain("Este profissional não atende mais pela Planta y Raiz. Veja os médicos disponíveis.");
  });
  it("a pausa de Ana Karoliny é reversível e preserva o cadastro-base", () => {
    expect(ruleIds("R=302")).toContain("med-ana-karoliny");
    expect(nginxRuleIds("302")).toContain("med-ana-karoliny");
    expect(professionals.some((p) => p.id === "med-ana-karoliny")).toBe(true);
  });
});
