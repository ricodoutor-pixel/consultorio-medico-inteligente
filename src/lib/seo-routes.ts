// Metadados de cada rota pública para o HTML estático gerado depois do build (scripts/prerender-routes.mjs).
// Fonte: os mesmos dados do site (seo-config, páginas de conteúdo, cidades, tratamentos, vitrine).
// O manifesto src/data/seo-routes.json é conferido por src/lib/seo-routes.test.ts.
import { routeSEOMap } from "@/lib/seo-config";
import { CITY_PAGES } from "@/data/cidades";
import { CLINIC_PATH, GUIA_H1, clinicJsonLd, clinicPreload, clinicStaticHtml, guiaJsonLd, guiaStaticHtml } from "@/data/presencial-guia";
import { TEMAS, temaJsonLd, temaStaticHtml } from "@/data/presencial-temas";
import { CONDITIONS } from "@/data/condicoes";
import { professionals } from "@/data/professionals";
import { publicPracticeAreas } from "@/lib/practice-areas";
import { isPublicProfessionalVisible } from "@/lib/public-professional-visibility";
import { buildDoctorDescription, buildDoctorTitle, buildPhysicianJsonLd, buildProfessionalDescription, buildProfessionalTitle, councilOfCategory } from "@/lib/doctor-seo";

export const SITE = "https://plantayraiz.com.br";

export interface SeoRoute {
  path: string;
  title: string;
  description: string;
  h1: string;
  ogType: "website" | "article" | "profile";
  breadcrumbs: { name: string; path: string }[];
  jsonLd?: Record<string, unknown>;
  /** Etiqueta <link> para adiantar a foto do topo. */
  preload?: string;
  /** Corpo estático próprio; sem ele, o gerador usa o resumo padrão. */
  staticBody?: string;
}

const SECTION: Record<string, string> = {
  profissionais: "Médicos",
  "medicos-canabidiol": "Médicos por cidade",
  tratamentos: "Tratamentos",
  presencial: "Presencial",
};

const clean = (t: string) => t.replace(/\s+/g, " ").trim();
const beforeBar = (t: string) => clean(t.split("|")[0]);

function crumbs(path: string, name: string) {
  const parts = path.split("/").filter(Boolean);
  const list = [{ name: "Início", path: "/" }];
  if (parts.length >= 2 && SECTION[parts[0]]) list.push({ name: SECTION[parts[0]], path: `/${parts[0]}` });
  list.push({ name, path });
  return list;
}

function escHtml(s: string): string {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function doctorRoute(path: string, id: string): SeoRoute | null {
  const p = professionals.find((x) => x.id === id);
  if (!p || !isPublicProfessionalVisible({ id: p.id, name: p.name, crm: p.crm })) return null;
  const isPhysician = p.category === "Médicos Prescritores" && (p.councilLabel ?? "CRM") === "CRM";
  const areas = publicPracticeAreas(p.tags);
  const specialty = areas[0] || (isPhysician ? "Clínica Geral e Saúde Integrativa" : p.category);
  const council = councilOfCategory(p.category);
  const title = isPhysician || !council ? buildDoctorTitle(p.name, specialty) : buildProfessionalTitle(p.name);
  let description = isPhysician || !council ? buildDoctorDescription(p.name, p.crm) : buildProfessionalDescription(p.name, council, p.crm);
  if (description.length > 155) description = `${description.slice(0, 152)}...`;
  const councilText = council ? `${council} ${p.crm}` : p.crm;
  const bio = clean(p.bio || "");
  const location = clean(p.location || "Atendimento online para todo o Brasil");
  const staticBody =
    `<noscript><main>` +
    `<nav><a href="/">Início</a> › <a href="/profissionais">Profissionais</a> › ${escHtml(clean(p.name))}</nav>` +
    `<h1>${escHtml(clean(p.name))} — ${escHtml(specialty)}</h1>` +
    `<p><strong>Registro profissional verificado:</strong> ${escHtml(councilText)} · <strong>Categoria:</strong> ${escHtml(p.category)} · <strong>Atendimento:</strong> ${escHtml(location)}.</p>` +
    (bio ? `<section><h2>Sobre o profissional</h2><p>${escHtml(bio)}</p></section>` : "") +
    (areas.length ? `<section><h2>Áreas de atuação</h2><ul>${areas.map((a) => `<li>${escHtml(a)}</li>`).join("")}</ul></section>` : "") +
    `<section><h2>Como agendar consulta online</h2><p>Escolha o horário disponível, realize o pagamento seguro via Pix ou cartão (consulta por vídeo R$ 150, consulta por chat R$ 100 ou retorno R$ 90) e entre na sala de telemedicina. A receita digital com assinatura ICP-Brasil é emitida exclusivamente quando há indicação clínica na avaliação médica.</p></section>` +
    `<p><a href="/profissionais">Ver todos os profissionais</a> · <a href="/orientacao-tecnica">Orientação Técnica (R$ 30)</a> · <a href="/presencial/1cor-umcor-barueri-alphaville">Atendimento presencial 1Cor (UMCOR)</a></p>` +
    `</main></noscript>`;
  return {
    path,
    title,
    description,
    h1: clean(p.name),
    ogType: "profile",
    breadcrumbs: crumbs(path, clean(p.name)),
    jsonLd: isPhysician ? buildPhysicianJsonLd({ name: p.name, specialty, crm: p.crm, url: `${SITE}${path}` }) : undefined,
    staticBody,
  };
}

/** Rotas públicas (as do sitemap, sem a home, que já é o index.html). */
export function buildSeoRoutes(paths: string[]): SeoRoute[] {
  const out: SeoRoute[] = [];
  for (const path of paths) {
    if (path === "/") continue;
    const [first, second] = path.split("/").filter(Boolean);
    if (first === "profissionais" && second) {
      const r = doctorRoute(path, second);
      if (r) out.push(r);
      continue;
    }
    if (first === "medicos-canabidiol" && second) {
      const c = CITY_PAGES.find((x) => x.slug === second);
      if (!c) continue;
      const h1 = `Médicos que prescrevem canabidiol em ${c.name}`;
      out.push({
        path,
        title: `${h1} | Telemedicina Planta y Raiz`,
        description: `Médicos aprovados em ${c.name} que atendem online na Planta y Raiz. Vídeo R$ 150, chat R$ 100. Atendimento para todo o Brasil.`,
        h1,
        ogType: "website",
        breadcrumbs: crumbs(path, c.name),
      });
      continue;
    }
    if (first === "tratamentos" && second) {
      const c = CONDITIONS[second];
      if (!c) continue;
      out.push({ path, title: c.title, description: c.description, h1: c.h1, ogType: "article", breadcrumbs: crumbs(path, beforeBar(c.h1.split(":")[0])) });
      continue;
    }
    const seo = routeSEOMap[path];
    if (!seo) continue;
    if (path === "/presencial") {
      out.push({ path, title: clean(seo.title), description: clean(seo.description), h1: GUIA_H1, ogType: "website", breadcrumbs: crumbs(path, "Presencial"), jsonLd: guiaJsonLd(SITE), staticBody: guiaStaticHtml() });
      continue;
    }
    if (path === CLINIC_PATH) {
      const h1 = clean(seo.h1!);
      out.push({ path, title: clean(seo.title), description: clean(seo.description), h1, ogType: "website", breadcrumbs: crumbs(path, "Clínica 1Cor (UMCOR) em Barueri"), jsonLd: clinicJsonLd(SITE), preload: clinicPreload(), staticBody: clinicStaticHtml(h1) });
      continue;
    }
    const tema = TEMAS.find((t) => t.path === path);
    if (tema) {
      out.push({ path, title: clean(seo.title), description: clean(seo.description), h1: tema.h1, ogType: "article", breadcrumbs: crumbs(path, tema.short), jsonLd: temaJsonLd(tema, SITE), staticBody: temaStaticHtml(tema) });
      continue;
    }
    const h1 = path === "/profissionais" ? "Lista de médicos prescritores de cannabis medicinal" : clean(seo.h1 || beforeBar(seo.title));
    out.push({ path, title: clean(seo.title), description: clean(seo.description), h1, ogType: "website", breadcrumbs: crumbs(path, beforeBar(seo.title)) });
  }
  return out;
}
