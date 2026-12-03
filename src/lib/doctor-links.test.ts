import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { normalizeInstagram, normalizeWebsite } from "@/lib/doctor-links";
import { buildPhysicianJsonLd } from "@/lib/doctor-seo";

describe("Instagram e site do médico (sameAs do Google)", () => {
  it("aceita @, link curto ou completo do Instagram", () => {
    expect(normalizeInstagram("@dra.ana")).toBe("https://www.instagram.com/dra.ana");
    expect(normalizeInstagram("instagram.com/dra.ana/")).toBe("https://www.instagram.com/dra.ana");
    expect(normalizeInstagram("https://www.instagram.com/dra.ana?igsh=x")).toBe("https://www.instagram.com/dra.ana");
    expect(normalizeInstagram("")).toBeNull();
    expect(normalizeInstagram("javascript:alert(1)")).toBeNull();
  });

  it("site só com https e domínio", () => {
    expect(normalizeWebsite("clinica.com.br")).toBe("https://clinica.com.br");
    expect(normalizeWebsite("http://clinica.com.br")).toBe("https://clinica.com.br");
    expect(normalizeWebsite("javascript:alert(1)")).toBeNull();
    expect(normalizeWebsite("sem dominio")).toBeNull();
  });

  it("a página do médico manda os links para o sameAs e a vitrine lê as colunas novas", () => {
    const ld = buildPhysicianJsonLd({ name: "Dra. Ana", specialty: "Clínica Geral", url: "https://plantayraiz.com.br/profissionais/x", instagramUrl: "https://www.instagram.com/dra.ana", websiteUrl: "https://clinica.com.br" }) as { sameAs?: string[] };
    expect(ld.sameAs).toEqual(["https://www.instagram.com/dra.ana", "https://clinica.com.br"]);
    expect(readFileSync("src/pages/Profissionais.tsx", "utf8")).toMatch(/instagramUrl: pro\.instagramUrl/);
    expect(readFileSync("src/lib/public-doctor-fields.ts", "utf8")).toMatch(/instagram_url,website_url/);
  });
});
