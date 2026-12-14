/** Texto visível de /presencial e fonte do HTML estático e dos dados estruturados (src/lib/seo-routes.ts). */
import { CLINIC_OFFER as o } from "@/data/clinic-offer";
import { CLINIC_FAQ, FALLBACK_CLINICS } from "@/data/partner-clinics";

export const CLINIC_PATH = "/presencial/1cor-umcor-barueri-alphaville";

/** Páginas de conteúdo ligadas à unidade de Barueri. */
export const TEMA_LINKS = [
  { path: "/presencial/barueri/teste-ergometrico", name: "Teste ergométrico em Barueri" },
  { path: "/presencial/barueri/holter-mapa", name: "Holter e MAPA 24h em Barueri" },
  { path: "/presencial/barueri/reabilitacao-cardiaca", name: "Reabilitação cardíaca em Barueri" },
  { path: "/presencial/barueri/canabidiol", name: "Canabidiol em Barueri" },
];

/** Título de /presencial, que mostra só o mapa e os cartões das clínicas. */
export const GUIA_H1 = "Clínicas presenciais parceiras da Planta y Raiz";

export const GUIA = {
  h1: "Exames do coração em Barueri e Alphaville, na Clínica 1Cor (UMCOR)",
  intro:
    "A Clínica 1Cor — UMCOR (União de Médicos do Coração, também procurada como Clínica Um Cor) fica ao lado da estação Barueri da CPTM e atende Barueri, Alphaville e Tamboré. O paciente escolhe o horário, paga pela internet e é atendido com hora marcada.",
  cta: "Escolha o exame, pague por Pix ou cartão e confirme seu horário.",

  coracaoSecao: "Reabilitação cardíaca: a vida depois da cirurgia do coração",
  coracaoTitulo: "Conteúdo de cardiologia para quem operou o coração. A reabilitação é feita na 1Cor (UMCOR), com liberação do cardiologista.",
  coracao: [
    { t: "As primeiras semanas", p: "O corpo se recupera da operação e o cansaço é comum. Caminhadas curtas, sono e alimentação leve costumam ajudar. Quem teve o osso do peito aberto precisa evitar peso e esforço com os braços pelo tempo que o cirurgião definir." },
    { t: "Reabilitação supervisionada", p: "Com a liberação do cardiologista, o exercício volta aos poucos, com pressão, batimentos e sintomas acompanhados. O teste ergométrico ou a ergoespirometria ajudam a definir uma intensidade segura para cada pessoa." },
    { t: "Trabalho, direção, viagens e vida íntima", p: "Cada atividade tem seu tempo, que depende da cirurgia, do trabalho e da recuperação. A volta é gradual e combinada com o médico." },
    { t: "Cuidar do coração todos os dias", p: "Controlar pressão, colesterol e diabetes, não fumar, tomar os remédios como foram receitados e cuidar do sono e do humor. Tristeza e medo depois da cirurgia são frequentes e também merecem tratamento." },
    { t: "Acompanhamento individual", p: "O cardiologista segue responsável pelo tratamento do coração. Não comece, troque nem pare remédios por conta própria e conte ao médico tudo o que você usa." },
  ],
  alerta: "Dor no peito, falta de ar, desmaio, febre ou secreção na cicatriz: ligue 192 ou vá ao pronto-socorro.",
  aviso: "Conteúdo educativo. Não substitui a consulta nem as orientações do seu cirurgião.",

  servicosTitulo: "Exames e especialidades em Barueri",
  servicos: [
    "Consulta presencial com médico prescritor, de segunda a sexta, das 7h às 17h: R$ 450", "Avaliação cardiológica: sob consulta", "Programa de reabilitação cardíaca: R$ 3.060", "Teste ergométrico: R$ 175", "Ergoespirometria: R$ 580",
    "Holter 24h: R$ 175", "MAPA 24h: R$ 175", "Eletrocardiograma (ECG): R$ 75", "Ecocardiograma transtorácico com Doppler colorido: R$ 250", "Ecocardiograma pediátrico: sob consulta", "Saúde do atleta e cardiologia esportiva", "Vacinas, inclusive em empresas e condomínios", "Clínica médica", "Enfermagem", "Estética",
  ],
  bairrosTitulo: "Perto de você em Barueri e Alphaville",
  bairros: ["Alphaville", "Tamboré", "Vila São João", "Centro de Barueri", "Bethaville", "Aldeia de Barueri", "Jardim Belval", "Jardim Silveira", "Parque Imperial", "Boa Vista"],

  faqTitulo: "Perguntas frequentes",
  faq: [
    { q: "Como será minha vida depois da cirurgia cardíaca?", a: "A maioria das pessoas volta às atividades aos poucos, com acompanhamento do cardiologista, reabilitação supervisionada e controle de pressão, colesterol e diabetes. O tempo varia conforme a cirurgia e cada paciente." },
    { q: "Qual é o horário de atendimento?", a: "Segunda a sexta, das 7h às 17h; sábado, das 8h30 às 13h. Exames com hora marcada, pela página da clínica. A clínica não atende de 21/12/2026 a 04/01/2027." },
    { q: "A clínica atende quem mora em Alphaville e Tamboré?", a: "Sim. A 1Cor fica na Av. Henriqueta Mendes Guerra, 616, ao lado da estação Barueri da CPTM, e recebe pacientes de Alphaville, Tamboré e região." },
  ],
};


const GALLERY = FALLBACK_CLINICS[0].page.gallery ?? [];
export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Mesmo conteúdo da tela, para quem lê o HTML sem JavaScript (buscadores). */
export function guiaStaticHtml(): string {
  return `<noscript><main><nav><a href="/">Início</a> › Presencial</nav><h1>${esc(GUIA_H1)}</h1><ul>${FALLBACK_CLINICS.map((c) => `<li><a href="/presencial/${c.slug}">${esc(c.name)}, ${esc(c.city)}/${c.state}: Agendamento</a></li>`).join("")}</ul>` +
    `<h2>${esc(o.title)}</h2><p>${esc(o.intro)}</p><h3>${esc(o.servicesTitle)}</h3><ul>${o.services.map((s) => `<li>${esc(s.t)}: ${esc(s.p)}${s.extra ? ` (${esc(o.extraLabel)})` : ""}</li>`).join("")}</ul>` +
    `<h3>${esc(o.marketTitle)}</h3><p>${esc(o.marketText)} ${esc(o.marketNote)}</p>` +
    `<h3>${esc(o.audienceTitle)}</h3><ul>${o.audiences.map((a) => `<li>${esc(a.t)}: ${esc(a.p)}</li>`).join("")}</ul><p>${esc(o.partnersText)} <a href="mailto:contato@plantayraiz.com.br">${esc(o.partnersCta)}</a></p>` +
    `<h3>${esc(o.contractTitle)}</h3><p>${esc(o.contractIntro)}</p><ul>${o.contract.map((c) => `<li>${esc(c.t)}: ${esc(c.p)}</li>`).join("")}</ul>` +
    `<h3>${esc(o.splitTitle)}</h3><table><tr>${o.splitHead.map((h) => `<th>${esc(h)}</th>`).join("")}</tr>${o.split.map((r) => `<tr>${r.map((v) => `<td>${esc(v)}</td>`).join("")}</tr>`).join("")}</table><ul>${o.splitNotes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` +
    `<h3>${esc(o.stepsTitle)}</h3><ol>${o.steps.map((s) => `<li>${esc(s.t)}: ${esc(s.p)}</li>`).join("")}</ol></main></noscript>`;
}

/** HTML da página da 1Cor para buscadores (Googlebot lê no primeiro carregamento). */
export function clinicStaticHtml(h1: string): string {
  const allFaq = [...CLINIC_FAQ, ...GUIA.faq.filter((g) => !CLINIC_FAQ.some((c) => c.q === g.q))];
  return `<noscript><main><nav><a href="/">Início</a> › <a href="/presencial">Presencial</a> › Clínica 1Cor (UMCOR) Barueri e Alphaville</nav><h1>${esc(h1)}</h1><p>${esc(GUIA.intro)} ${esc(GUIA.cta)}</p>` +
    `${GALLERY.map((i) => `<img src="${i.src}" alt="${esc(i.alt)}" loading="lazy">`).join("")}` +
    `<section><h2>${esc(GUIA.coracaoSecao)}</h2><p>${esc(GUIA.coracaoTitulo)}</p>${GUIA.coracao.map((c) => `<h3>${esc(c.t)}</h3><p>${esc(c.p)}</p>`).join("")}<p>${esc(GUIA.alerta)}</p><p>${esc(GUIA.aviso)}</p></section>` +
    `<section><h2>${esc(GUIA.servicosTitulo)}</h2><ul>${GUIA.servicos.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></section>` +
    `<section><h2>${esc(GUIA.bairrosTitulo)}</h2><p>${esc(GUIA.bairros.join(", "))}.</p></section>` +
    `<section><h2>${esc(GUIA.faqTitulo)}</h2>${allFaq.map((x) => `<h3>${esc(x.q)}</h3><p>${esc(x.a)}</p>`).join("")}</section>` +
    `<ul>${TEMA_LINKS.map((t) => `<li><a href="${t.path}">${esc(t.name)}</a></li>`).join("")}</ul><p><a href="/presencial">Mapa da rede presencial</a> · <a href="/medicos-canabidiol/sao-paulo">Médicos em São Paulo</a></p></main></noscript>`;
}

export const faqLd = (faq: { q: string; a: string }[]) => ({ "@type": "FAQPage", mainEntity: faq.map((x) => ({ "@type": "Question", name: x.q, acceptedAnswer: { "@type": "Answer", text: x.a } })) });

export const guiaJsonLd = (site: string): Record<string, unknown> => ({
  "@context": "https://schema.org", "@type": "CollectionPage", name: GUIA_H1, url: `${site}/presencial`, about: { "@id": `${site}${CLINIC_PATH}#clinica` },
});

/** A foto do topo começa a baixar antes do aplicativo. */
export function clinicPreload(): string {
  const s = FALLBACK_CLINICS[0].page.slides?.[0];
  return s ? `<link rel="preload" as="image" media="(max-width: 767px)" imagesrcset="${s.mobile_srcset}" imagesizes="100vw" fetchpriority="high"><link rel="preload" as="image" media="(min-width: 768px)" imagesrcset="${s.srcset}" imagesizes="100vw" fetchpriority="high">` : "";
}

export function clinicJsonLd(site: string): Record<string, unknown> {
  const hours = (days: string[], opens: string, closes: string) => ({ "@type": "OpeningHoursSpecification", dayOfWeek: days, opens, closes });
  const clinic = `${site}${CLINIC_PATH}#clinica`;
  const allFaq = [...CLINIC_FAQ, ...GUIA.faq.filter((g) => !CLINIC_FAQ.some((c) => c.q === g.q))];
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "MedicalClinic", "@id": clinic, name: "Clínica 1Cor (UMCOR — União de Médicos do Coração) Barueri / Alphaville", legalName: "UMCOR — União de Médicos do Coração e Serviços Ltda", telephone: "+55 11 99136-3154",
        sameAs: ["https://umcorsaude.com.br/", "https://www.instagram.com/umcor_/"],
        alternateName: ["1Cor", "UMCOR", "União de Médicos do Coração", "Umcor - União de Médicos do Coração", "Clínica 1Cor", "Clínica UMCOR", "Clínica Um Cor", "1Cor Barueri", "UMCOR Barueri", "1Cor Alphaville"],
        priceRange: "R$ 75–580", url: `${site}${CLINIC_PATH}`, image: GALLERY.map((i) => ({ "@type": "ImageObject", contentUrl: `${site}${i.src}`, url: `${site}${i.src}`, caption: i.alt })), logo: `${site}/clinicas/1cor/logo.webp`, medicalSpecialty: "Cardiovascular",
        address: { "@type": "PostalAddress", streetAddress: "Av. Henriqueta Mendes Guerra, 616, Vila São João", addressLocality: "Barueri", addressRegion: "SP", postalCode: "06402-215", addressCountry: "BR" },
        geo: { "@type": "GeoCoordinates", latitude: -23.5113, longitude: -46.8763 },
        openingHoursSpecification: [hours(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"], "07:00", "17:00"), hours(["Saturday"], "08:30", "13:00")],
        department: { "@type": "MedicalClinic", "@id": `${site}${CLINIC_PATH}#alphaville`, name: "Clínica 1Cor (UMCOR), Unidade Alphaville (consultório)", telephone: "+55 11 99136-3154", address: { "@type": "PostalAddress", streetAddress: "Alameda Madeira, 258, Sala 308, Alphaville", addressLocality: "Barueri", addressRegion: "SP", postalCode: "06454-010", addressCountry: "BR" } },
        areaServed: GUIA.bairros.map((name) => ({ "@type": "Place", name })),
      },
      {
        "@type": "MedicalWebPage",
        name: "Vida depois da cirurgia cardíaca — Reabilitação e Cardiologia na Clínica 1Cor (UMCOR) Barueri e Alphaville",
        url: `${site}${CLINIC_PATH}`,
        inLanguage: "pt-BR",
        about: { "@id": clinic },
        keywords: "1Cor, UMCOR, vida depois da cirurgia cardíaca, reabilitação cardíaca Barueri, cardiologia Alphaville",
      },
      ...([["Eletrocardiograma (ECG)", 75], ["Teste ergométrico", 175], ["Holter 24h", 175], ["MAPA 24h", 175], ["Ecocardiograma transtorácico com Doppler colorido", 250], ["Ergoespirometria", 580]] as const).map(([name, price]) => ({
        "@type": "Offer", price: price.toFixed(2), priceCurrency: "BRL", url: `${site}${CLINIC_PATH}`, offeredBy: { "@id": clinic }, itemOffered: { "@type": "MedicalTest", name },
      })),
      faqLd(allFaq),
    ],
  };
}
