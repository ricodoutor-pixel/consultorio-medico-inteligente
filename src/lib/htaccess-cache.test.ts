import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// CDN da Hostinger não limpa a cada deploy (03/12/2026): os cabeçalhos de cache vêm do .htaccess.
const h = readFileSync("public/.htaccess", "utf8").replace(/\r\n/g, "\n");
const at = (needle: string) => {
  const i = h.indexOf(needle);
  expect(i, needle).toBeGreaterThanOrEqual(0);
  return i;
};

const GENERIC_JS = '<FilesMatch "\\.(js|mjs|css|json|webmanifest|woff2?|ttf)$">';
const HASHED = '<FilesMatch "-[A-Za-z0-9_-]{8}\\.(js|mjs|css|woff2?|ttf)$">';
const HTML = '<FilesMatch "\\.html?$">';
const SW = '<FilesMatch "^(sw\\.js|service-worker\\.js|manifest\\.json|manifest\\.webmanifest)$">';
const SITEMAP = '<FilesMatch "^(sitemap.*\\.xml|robots\\.txt)$">';

describe("cabeçalhos de cache", () => {
  it("bundles com hash: 1 ano imutável, depois da regra genérica de .js", () => {
    expect(at(GENERIC_JS)).toBeLessThan(at(HASHED));
    expect(h).toContain(`${HASHED}\n    Header set Cache-Control "public, max-age=31536000, immutable"`);
  });

  it("HTML no-cache; rotas com dados de usuário private, no-store (na mesma regra, depois)", () => {
    expect(h).toContain(
      `${HTML}\n    Header set Cache-Control "no-cache"\n    Header set Cache-Control "private, no-store" env=PYR_PRIVATE\n    Header set Cache-Control "private, no-store" env=REDIRECT_PYR_PRIVATE`,
    );
    const mark = h.match(/RewriteRule \^\(([^)]+)\)\(\/\.\*\)\?\$ - \[E=PYR_PRIVATE:1\]/);
    expect(mark).toBeTruthy();
    for (const r of ["login", "cadastro", "pagar", "pagamento", "consulta", "dashboard", "admin", "auth", "carteira"]) {
      expect(mark![1].split("|")).toContain(r);
    }
  });

  it("service worker nunca guardado e vem depois da regra de bundles", () => {
    expect(at(HASHED)).toBeLessThan(at(SW));
    expect(h).toContain(`${SW}\n    Header set Cache-Control "no-cache, no-store, must-revalidate, max-age=0"`);
  });

  it("sitemap e robots: 1 hora", () => {
    expect(h).toContain(`${SITEMAP}\n    Header set Cache-Control "public, max-age=3600"`);
  });
});
