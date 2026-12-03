// HTML estático por rota pública (03/12/2026). Roda depois do `vite build` (npm run build).
// Lê src/data/seo-routes.json (conferido por src/lib/seo-routes.test.ts) e, para cada rota, grava
// dist/_seo/<rota>.html com title, description, canonical, Open Graph, Twitter Card, BreadcrumbList e um
// <noscript> com H1 e resumo. O app React continua igual (o <noscript> não aparece quando há JavaScript).
// O .htaccess entrega dist/_seo/<a>.html em /<a> e dist/_seo/<a>__<b>.html em /<a>/<b>, sem redirecionar.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const SITE = "https://plantayraiz.com.br";
const DIST = resolve("dist");
const OUT = resolve(DIST, "_seo");
const template = resolve(DIST, "index.html");
const manifest = resolve("src/data/seo-routes.json");

if (!existsSync(template) || !existsSync(manifest)) {
  console.warn("[prerender] dist/index.html ou src/data/seo-routes.json ausente — nada gerado.");
  process.exit(0);
}

const base = readFileSync(template, "utf8");
const routes = JSON.parse(readFileSync(manifest, "utf8"));

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const jsonForScript = (o) => JSON.stringify(o).replace(/</g, "\\u003c");

/** Troca o conteúdo de todas as tags que casam; avisa se alguma não existir no template. */
function setAll(html, re, value, label) {
  let n = 0;
  const out = html.replace(re, (_m, pre, _old, post) => {
    n++;
    return `${pre}${value}${post}`;
  });
  if (!n) console.warn(`[prerender] tag não encontrada no template: ${label}`);
  return out;
}

function render(r) {
  const url = `${SITE}${r.path}`;
  const t = esc(r.title);
  const d = esc(r.description);
  let html = base;
  html = setAll(html, /(<title>)([^<]*)(<\/title>)/g, t, "title");
  html = setAll(html, /(<meta\s+name="description"\s+content=")([^"]*)(")/g, d, "description");
  html = setAll(html, /(<link\s+rel="canonical"\s+href=")([^"]*)(")/g, esc(url), "canonical");
  html = setAll(html, /(<meta\s+property="og:url"\s+content=")([^"]*)(")/g, esc(url), "og:url");
  html = setAll(html, /(<meta\s+property="og:title"\s+content=")([^"]*)(")/g, t, "og:title");
  html = setAll(html, /(<meta\s+property="og:description"\s+content=")([^"]*)(")/g, d, "og:description");
  html = setAll(html, /(<meta\s+property="og:type"\s+content=")([^"]*)(")/g, esc(r.ogType), "og:type");
  html = setAll(html, /(<meta\s+property="og:image:alt"\s+content=")([^"]*)(")/g, t, "og:image:alt");
  html = setAll(html, /(<meta\s+name="twitter:title"\s+content=")([^"]*)(")/g, t, "twitter:title");
  html = setAll(html, /(<meta\s+name="twitter:description"\s+content=")([^"]*)(")/g, d, "twitter:description");
  html = setAll(html, /(<meta\s+name="twitter:image:alt"\s+content=")([^"]*)(")/g, t, "twitter:image:alt");

  // FAQPage só onde as perguntas aparecem (home e páginas de perguntas frequentes); nas outras sai do @graph.
  if (!/^\/(faq|perguntas-frequentes)$/.test(r.path)) {
    html = html.replace(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g, (whole, body) => {
      try {
        const j = JSON.parse(body);
        if (!Array.isArray(j["@graph"])) return whole;
        const graph = j["@graph"].filter((n) => [].concat(n["@type"]).indexOf("FAQPage") === -1);
        if (graph.length === j["@graph"].length) return whole;
        return `<script type="application/ld+json">${jsonForScript({ ...j, "@graph": graph })}</script>`;
      } catch {
        return whole;
      }
    });
  }

  const breadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: r.breadcrumbs.map((b, i) => ({ "@type": "ListItem", position: i + 1, name: b.name, item: `${SITE}${b.path === "/" ? "/" : b.path}` })),
  };
  let ld = `<script type="application/ld+json" data-prerender="breadcrumb">${jsonForScript(breadcrumb)}</script>`;
  if (r.jsonLd) ld += `\n    <script type="application/ld+json" data-prerender="page">${jsonForScript(r.jsonLd)}</script>`;
  html = html.replace(/<\/head>/i, `    ${ld}\n  </head>`);

  const nav = r.breadcrumbs.map((b) => `<a href="${esc(b.path)}">${esc(b.name)}</a>`).join(" › ");
  const noscript = `<noscript><main><nav>${nav}</nav><h1>${esc(r.h1)}</h1><p>${d}</p><p><a href="/profissionais">Lista de médicos</a> · <a href="/tratamentos">Tratamentos</a> · <a href="/perguntas-frequentes">Perguntas frequentes</a></p></main></noscript>`;
  html = html.replace(/<body([^>]*)>/i, `<body$1>\n    ${noscript}`);
  return html;
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
let n = 0;
for (const r of routes) {
  const parts = r.path.split("/").filter(Boolean);
  if (!parts.length || parts.length > 2 || parts.some((p) => !/^[a-z0-9-]+$/.test(p))) {
    console.warn(`[prerender] rota ignorada (formato): ${r.path}`);
    continue;
  }
  writeFileSync(resolve(OUT, `${parts.join("__")}.html`), render(r), "utf8");
  n++;
}
console.log(`[prerender] ${n} páginas em dist/_seo/`);
