import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildSeoRoutes } from "@/lib/seo-routes";

// Manifesto das rotas públicas para o HTML estático (scripts/prerender-routes.mjs).
// Para atualizar depois de mudar páginas/sitemap: UPDATE_SEO_ROUTES=1 npx vitest run src/lib/seo-routes.test.ts
const MANIFEST = "src/data/seo-routes.json";
const sitemapPaths = [...readFileSync("public/sitemap.xml", "utf8").matchAll(/<loc>https:\/\/plantayraiz\.com\.br([^<]*)<\/loc>/g)].map((m) => m[1] || "/");
const routes = buildSeoRoutes(sitemapPaths);

describe("rotas públicas com metadados próprios", () => {
  it("o manifesto está atualizado", () => {
    const json = JSON.stringify(routes, null, 1) + "\n";
    if (process.env.UPDATE_SEO_ROUTES === "1" || !existsSync(MANIFEST)) writeFileSync(MANIFEST, json);
    expect(readFileSync(MANIFEST, "utf8").replace(/\r\n/g, "\n")).toBe(json);
  });

  it("toda rota do sitemap (menos a home) tem title, description e H1", () => {
    const covered = new Set(routes.map((r) => r.path));
    const missing = sitemapPaths.filter((p) => p !== "/" && !covered.has(p));
    expect(missing).toEqual([]);
    for (const r of routes) {
      expect(r.title.length, r.path).toBeGreaterThan(10);
      expect(r.description.length, r.path).toBeGreaterThan(30);
      expect(r.description.length, r.path).toBeLessThanOrEqual(160);
      expect(r.h1.length, r.path).toBeGreaterThan(3);
    }
  });

  it("title e description são únicos", () => {
    const titles = routes.map((r) => r.title);
    const descs = routes.map((r) => r.description);
    expect(titles.length - new Set(titles).size, "títulos repetidos").toBe(0);
    expect(descs.length - new Set(descs).size, "descrições repetidas").toBe(0);
  });
});
