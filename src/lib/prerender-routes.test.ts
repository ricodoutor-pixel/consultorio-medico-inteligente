import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// HTML pronto por rota pública (03/12/2026): gerado no build e entregue pelo .htaccess sem redirecionar.
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const h = readFileSync("public/.htaccess", "utf8").replace(/\r\n/g, "\n");
const robots = readFileSync("public/robots.txt", "utf8");

describe("páginas pré-renderizadas", () => {
  it("o build gera as páginas depois do vite build", () => {
    expect(pkg.scripts.build).toMatch(/vite build && .*node scripts\/prerender-routes\.mjs/);
  });

  it("o servidor entrega dist/_seo sem redirecionar e antes do fallback do app", () => {
    const one = h.indexOf("RewriteRule ^([a-z0-9-]+)/?$ /_seo/$1.html [L]");
    const two = h.indexOf("RewriteRule ^([a-z0-9-]+)/([a-z0-9-]+)/?$ /_seo/$1__$2.html [L]");
    const fallback = h.indexOf("RewriteRule . /index.html [L]");
    expect(one).toBeGreaterThan(0);
    expect(two).toBeGreaterThan(one);
    expect(fallback).toBeGreaterThan(two);
    expect(h).toContain("RewriteCond %{DOCUMENT_ROOT}/_seo/$1.html -f");
    expect(h).toContain("RewriteCond %{DOCUMENT_ROOT}/_seo/$1__$2.html -f");
    // 404/301 de perfis fora da vitrine continuam valendo antes.
    expect(h.indexOf("[R=404,L]")).toBeLessThan(one);
  });

  it("os arquivos internos não são indexados pelo endereço /_seo/", () => {
    expect(robots).toContain("Disallow: /_seo/");
  });
});
