// HTML estático por rota pública (03/12/2026). Roda depois do `vite build` (npm run build).
// Lê src/data/seo-routes.json (conferido por src/lib/seo-routes.test.ts) e, para cada rota, grava
// dist/_seo/<rota>.html com title, description, canonical, Open Graph, Twitter Card, BreadcrumbList e um
// <noscript> com H1 e resumo. O app React continua igual (o <noscript> não aparece quando há JavaScript).
// O .htaccess entrega dist/_seo/<a>.html em /<a> e dist/_seo/<a>__<b>[__<c>].html em /<a>/<b>[/<c>], sem redirecionar.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import { loadConfigFromFile } from "vite";

const SITE = "https://plantayraiz.com.br";
const OFFICIAL_SUPABASE_URL = "https://wodtrijccrliolbsvtyk.supabase.co";
const DIST = resolve("dist");
const OUT = resolve(DIST, "_seo");
const template = resolve(DIST, "index.html");
const manifest = resolve("src/data/seo-routes.json");
const sitemap = resolve(DIST, "sitemap.xml");

if (!existsSync(template) || !existsSync(manifest)) {
  console.warn("[prerender] dist/index.html ou src/data/seo-routes.json ausente — nada gerado.");
  process.exit(0);
}

const base = readFileSync(template, "utf8");
const routes = JSON.parse(readFileSync(manifest, "utf8"));

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const jsonForScript = (o) => JSON.stringify(o).replace(/</g, "\\u003c");

function publicConfigValue(define, name) {
  const raw = define?.[`import.meta.env.${name}`];
  if (typeof raw !== "string") return "";
  try {
    return JSON.parse(raw);
  } catch {
    return "";
  }
}

async function getPublicSupabaseConfig() {
  const loaded = await loadConfigFromFile(
    { command: "build", mode: process.env.NODE_ENV === "development" ? "development" : "production" },
    resolve("vite.config.ts"),
  );
  const define = loaded?.config?.define;
  const url = process.env.VITE_SUPABASE_URL || publicConfigValue(define, "VITE_SUPABASE_URL");
  const key =
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    publicConfigValue(define, "VITE_SUPABASE_PUBLISHABLE_KEY");

  if (url !== OFFICIAL_SUPABASE_URL || typeof key !== "string" || !key) {
    throw new Error("Missing public configuration for the official Supabase project.");
  }
  if (key.startsWith("sb_secret_")) {
    throw new Error("The prerender process accepts only a public Supabase key.");
  }
  if (key.split(".").length === 3) {
    try {
      const payload = JSON.parse(Buffer.from(key.split(".")[1], "base64").toString("utf8"));
      if (payload.role && payload.role !== "anon") {
        throw new Error("The prerender process accepts only an anonymous Supabase key.");
      }
    } catch (error) {
      if (error instanceof SyntaxError) {
        throw new Error("The public Supabase key could not be validated.");
      }
      throw error;
    }
  }

  return { url, key };
}

/** Clínicas publicadas no mapa que ainda não têm página fixa no manifesto. */
async function fetchClinicRoutes() {
  const { url, key } = await getPublicSupabaseConfig();
  const res = await fetch(`${url}/rest/v1/partner_clinics?status=eq.active&select=name,slug,description,specialty,address,neighborhood,city,state,zip_code,latitude,longitude,opening_hours,services,public_contact,page,doctor_name,doctor_crm`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`clinics HTTP ${res.status}`);
  const known = new Set(routes.map((r) => r.path));
  return (await res.json()).filter((c) => /^[a-z0-9-]+$/.test(c.slug ?? "") && !known.has(`/presencial/${c.slug}`)).map((c) => {
    const path = `/presencial/${c.slug}`;
    const h1 = c.page?.title || c.name;
    const description = `${c.name}: ${c.description || c.specialty || "atendimento presencial"} ${c.city}/${c.state}.`.slice(0, 157);
    const services = (c.services ?? []).filter((s) => !(s.kind === "consulta" && !(c.doctor_name && c.doctor_crm)));
    const clinic = `${SITE}${path}#clinica`;
    const images = (c.page?.gallery ?? []).filter((i) => /^https:\/\//.test(i?.src ?? ""));
    return {
      path, title: `${c.name} | Planta y Raiz`, description, h1, ogType: "website",
      breadcrumbs: [{ name: "Início", path: "/" }, { name: "Presencial", path: "/presencial" }, { name: c.name, path }],
      jsonLd: { "@context": "https://schema.org", "@graph": [
        { "@type": "MedicalClinic", "@id": clinic, name: c.name, url: `${SITE}${path}`, telephone: c.public_contact?.phone, image: images.map((i) => ({ "@type": "ImageObject", contentUrl: i.src, caption: i.alt })),
          address: { "@type": "PostalAddress", streetAddress: [c.address, c.neighborhood].filter(Boolean).join(", "), addressLocality: c.city, addressRegion: c.state, postalCode: c.zip_code, addressCountry: "BR" },
          geo: { "@type": "GeoCoordinates", latitude: c.latitude, longitude: c.longitude } },
        ...services.filter((s) => Number(s.price) > 0).map((s) => ({ "@type": "Offer", price: Number(s.price).toFixed(2), priceCurrency: "BRL", url: `${SITE}${path}`, offeredBy: { "@id": clinic }, itemOffered: { "@type": s.kind === "exame" ? "MedicalTest" : "Service", name: s.name } })),
        ...(c.page?.faq?.length ? [{ "@type": "FAQPage", mainEntity: c.page.faq.map((x) => ({ "@type": "Question", name: x.q, acceptedAnswer: { "@type": "Answer", text: x.a } })) }] : []),
      ] },
      staticBody: `<noscript><main><h1>${esc(h1)}</h1><p>${esc(description)}</p><p>${esc([c.address, c.neighborhood, c.city, c.state].filter(Boolean).join(", "))}. ${esc(c.opening_hours ?? "")}</p><ul>${services.map((s) => `<li>${esc(s.name)}</li>`).join("")}</ul></main></noscript>`,
    };
  });
}

async function fetchPublishedPosts() {
  const { url, key } = await getPublicSupabaseConfig();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    const makeQuery = (select) => new URLSearchParams({
      select,
      is_published: "eq.true",
      order: "created_at.desc",
      limit: "1000",
    });
    const request = (query) => fetch(`${url}/rest/v1/blog_posts?${query}`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      signal: controller.signal,
    });
    let response = await request(makeQuery(
      "title,slug,excerpt,content,author,created_at,updated_at,image_url,reviewer_name,reviewer_crm,reviewed_at,sources",
    ));
    if (response.status === 400) {
      console.warn("[prerender] blog governance columns unavailable; retrying with the legacy public schema.");
      response = await request(makeQuery(
        "title,slug,excerpt,content,author,created_at,updated_at,image_url,is_published",
      ));
    }
    if (!response.ok) {
      throw new Error(`Public blog query failed with HTTP ${response.status}.`);
    }
    const posts = await response.json();
    if (!Array.isArray(posts)) throw new Error("Public blog query returned an invalid response.");
    return posts.filter((post) =>
      typeof post.slug === "string" &&
      /^[a-z0-9-]+$/.test(post.slug) &&
      typeof post.title === "string" &&
      typeof post.content === "string",
    );
  } finally {
    clearTimeout(timeout);
  }
}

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
  if (r.preload) ld += `\n    ${r.preload}`;
  html = html.replace(/<\/head>/i, `    ${ld}\n  </head>`);

  const nav = r.breadcrumbs.map((b) => `<a href="${esc(b.path)}">${esc(b.name)}</a>`).join(" › ");
  const noscript = r.staticBody || `<noscript><main><nav>${nav}</nav><h1>${esc(r.h1)}</h1><p>${d}</p><p><a href="/profissionais">Lista de médicos</a> · <a href="/tratamentos">Tratamentos</a> · <a href="/perguntas-frequentes">Perguntas frequentes</a> · <a href="/presencial/1cor-umcor-barueri-alphaville">Clínica 1Cor (UMCOR) em Barueri</a></p></main></noscript>`;
  html = html.replace(/<body([^>]*)>/i, `<body$1>\n    ${noscript}`);
  return html;
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
let n = 0;
for (const r of routes) {
  const parts = r.path.split("/").filter(Boolean);
  if (!parts.length || parts.length > 3 || parts.some((p) => !/^[a-z0-9-]+$/.test(p))) {
    console.warn(`[prerender] rota ignorada (formato): ${r.path}`);
    continue;
  }
  writeFileSync(resolve(OUT, `${parts.join("__")}.html`), render(r), "utf8");
  n++;
}

function renderBlogPost(post) {
  const path = `/blog/${post.slug}`;
  const excerpt = String(post.excerpt ?? "").trim() || post.title;
  const description = excerpt.slice(0, 300);
  const title = `${post.title} | Blog Planta y Raiz`;
  const breadcrumbs = [
    { name: "Início", path: "/" },
    { name: "Blog", path: "/blog" },
    { name: post.title, path },
  ];
  const sources = Array.isArray(post.sources) ? post.sources : [];
  const content = renderToStaticMarkup(createElement(ReactMarkdown, {}, post.content));
  const reviewer = post.reviewer_name && post.reviewer_crm
    ? `<p>Revisão técnica: ${esc(post.reviewer_name)} · ${esc(post.reviewer_crm)}${post.reviewed_at ? ` · ${esc(new Date(post.reviewed_at).toLocaleDateString("pt-BR"))}` : ""}</p>`
    : "";
  const sourceList = sources.length
    ? `<section><h2>Fontes e referências</h2><ol>${sources.map((source) => `<li>${esc(source)}</li>`).join("")}</ol></section>`
    : "";
  const published = post.created_at && Number.isFinite(Date.parse(post.created_at))
    ? new Date(post.created_at).toISOString()
    : undefined;
  const modified = post.updated_at && Number.isFinite(Date.parse(post.updated_at))
    ? new Date(post.updated_at).toISOString()
    : published;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: post.title,
    description,
    mainEntityOfPage: `${SITE}${path}`,
    ...(post.image_url ? { image: post.image_url } : {}),
    ...(published ? { datePublished: published } : {}),
    ...(modified ? { dateModified: modified } : {}),
    author: { "@type": "Organization", name: "Planta y Raiz" },
    ...(post.reviewer_name && post.reviewer_crm
      ? { reviewedBy: { "@type": "Person", name: post.reviewer_name, identifier: post.reviewer_crm } }
      : {}),
  };
  const staticBody = `<noscript><main><nav><a href="/">Início</a> › <a href="/blog">Blog</a></nav><article><h1>${esc(post.title)}</h1><p>${esc(description)}</p>${reviewer}${content}${sourceList}</article></main></noscript>`;
  const page = {
    path,
    title,
    description,
    h1: post.title,
    ogType: "article",
    breadcrumbs,
    jsonLd,
    staticBody,
  };
  writeFileSync(resolve(OUT, `blog__${post.slug}.html`), render(page), "utf8");
  return { path, updatedAt: modified };
}

function updateSitemap(blogPages) {
  if (!existsSync(sitemap)) throw new Error("dist/sitemap.xml is missing.");
  let xml = readFileSync(sitemap, "utf8");
  xml = xml.replace(
    /<url>\s*<loc>https:\/\/plantayraiz\.com\.br\/blog\/[a-z0-9-]+<\/loc>[\s\S]*?<\/url>/g,
    "",
  );
  const entries = blogPages.map(({ path, updatedAt }) => {
    const lastmod = updatedAt ? `\n    <lastmod>${updatedAt.slice(0, 10)}</lastmod>` : "";
    return `  <url>\n    <loc>${SITE}${path}</loc>${lastmod}\n    <changefreq>monthly</changefreq>\n    <priority>0.6</priority>\n  </url>`;
  }).join("\n");
  if (!xml.includes("</urlset>")) throw new Error("dist/sitemap.xml has no urlset closing tag.");
  xml = xml.replace("</urlset>", `${entries ? `\n${entries}\n` : ""}</urlset>`);
  writeFileSync(sitemap, xml, "utf8");
}

try {
  const publishedPosts = await fetchPublishedPosts();
  const blogPages = publishedPosts.map(renderBlogPost);
  // Clínica nova entra no site sem travar a publicação se o banco não responder.
  const clinicPages = await fetchClinicRoutes().catch((e) => { console.warn(`[prerender] clínicas: ${e.message}`); return []; });
  for (const c of clinicPages) writeFileSync(resolve(OUT, `presencial__${c.path.split("/").pop()}.html`), render(c), "utf8");
  updateSitemap([...blogPages, ...clinicPages]);
  console.log(`[prerender] ${n} rotas fixas e ${blogPages.length} artigos em dist/_seo/; sitemap atualizado.`);
} catch (error) {
  console.error(`[prerender] Falha ao gerar páginas públicas do blog: ${error.message}`);
  process.exit(1);
}
