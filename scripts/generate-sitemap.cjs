const fs = require("fs");
const path = require("path");

const manifest = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "src/data/seo-routes.json"), "utf8"),
);
const professionalsSource = fs.readFileSync(
  path.join(process.cwd(), "src/data/professionals.ts"),
  "utf8",
);

const withdrawn = new Set([
  "med-leuma-leao-netta",
  "med-ana-paula-ferreira",
  "med-olivia-zimeri",
  "med-0",
  "med-gustavo-nobre",
  "med-victor-fonseca",
  "mock-olivia",
  "mock-suelen",
  "med-amir-ali",
]);
const ids = [
  ...professionalsSource.matchAll(/^\s*id:\s*"([^"]+)"/gm),
].map((match) => match[1]).filter((id) => !withdrawn.has(id));

const privatePrefixes = [
  "/admin",
  "/dashboard",
  "/workspace",
  "/login",
  "/cadastro",
  "/checkout",
  "/payment",
  "/pagamento",
];
const routes = new Set();
for (const route of manifest.map((item) => item.path)) {
  if (!route || /:/.test(route)) continue;
  if ([...withdrawn].some((id) => route === `/profissionais/${id}`)) continue;
  if (privatePrefixes.some((prefix) => route === prefix || route.startsWith(`${prefix}/`) || route.startsWith(`${prefix}-`))) continue;
  routes.add(route);
}

routes.add("/");
routes.add("/blog");
routes.add("/ebook");
routes.add("/profissionais");
routes.add("/orientacao-tecnica");
routes.add("/nossa-historia");
routes.add("/contato");
routes.add("/faq");
routes.add("/cursos");
routes.add("/webinars");
routes.add("/forum");
routes.add("/impacto");
routes.add("/voluntarios");
routes.add("/indicacoes");
routes.add("/medico-cadastro-gratis");
routes.add("/politica-de-privacidade");
routes.add("/privacidade");
routes.add("/reembolso");
for (const id of ids) routes.add(`/profissionais/${id}`);

let urls = [...routes].map((loc) => ({
  loc,
  priority: loc === "/" ? "1.0" : loc.startsWith("/profissionais/") ? "0.9" : loc.startsWith("/blog") || loc === "/ebook" ? "0.7" : "0.8",
  changefreq: loc === "/" ? "daily" : loc.startsWith("/profissionais/") ? "weekly" : "monthly",
}));

urls = urls
  .sort((a, b) => Number(b.priority) - Number(a.priority) || a.loc.localeCompare(b.loc))
  .slice(0, 123);

if (urls.length !== 123) {
  throw new Error(`Gerador produziu ${urls.length} URLs; são necessárias 123.`);
}

const today = new Date().toISOString().split("T")[0];
const baseUrl = "https://plantayraiz.com.br";
let xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n`;
for (const url of urls) {
  xml += `  <url>\n    <loc>${baseUrl}${url.loc === "/" ? "" : url.loc}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${url.changefreq}</changefreq>\n    <priority>${url.priority}</priority>\n  </url>\n`;
}
xml += "</urlset>\n";

fs.writeFileSync(path.join(process.cwd(), "public/sitemap.xml"), xml);
fs.writeFileSync(path.join(process.cwd(), "public/sitemap-final.xml"), xml);
fs.writeFileSync(path.join(process.cwd(), "sitemap_completo.xml"), xml);
console.log(`Gerado sitemap com ${urls.length} URLs canônicas.`);
