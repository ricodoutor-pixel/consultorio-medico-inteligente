/** Texto visível de /presencial e fonte do HTML estático e dos dados estruturados (src/lib/seo-routes.ts). */
export const CLINIC_PATH = "/presencial/1cor-umcor-barueri-alphaville";

/** Páginas de conteúdo ligadas à unidade de Barueri. */
export const TEMA_LINKS = [
  { path: "/presencial/barueri/teste-ergometrico", name: "Teste ergométrico em Barueri" },
  { path: "/presencial/barueri/holter-mapa", name: "Holter e MAPA 24h em Barueri" },
  { path: "/presencial/barueri/reabilitacao-cardiaca", name: "Reabilitação cardíaca em Barueri" },
  { path: "/presencial/barueri/canabidiol", name: "Canabidiol em Barueri" },
];

export const GUIA = {
  h1: "Exames do coração em Barueri e Alphaville, na Clínica 1Cor (UMCOR)",
  intro:
    "A Clínica 1Cor (UMCOR, também procurada como Clínica Um Cor) fica ao lado da estação Barueri da CPTM. O paciente escolhe o horário pela internet e é atendido com hora marcada.",
  cta: "Em breve: consulta com médico prescritor.",

  coracaoSecao: "Conteúdo: vida após a cirurgia cardíaca",
  coracaoTitulo: "Como será minha vida depois da cirurgia cardíaca? Conheça a reabilitação cardiológica na 1Cor (UMCOR)",
  coracao: [
    { t: "As primeiras semanas", p: "O corpo se recupera da operação e o cansaço é comum. Caminhadas curtas, sono e alimentação leve costumam ajudar. Quem teve o osso do peito aberto precisa evitar peso e esforço com os braços pelo tempo que o cirurgião definir." },
    { t: "Reabilitação supervisionada", p: "Com a liberação do cardiologista, o exercício volta aos poucos, com pressão, batimentos e sintomas acompanhados. O teste ergométrico ou a ergoespirometria ajudam a definir uma intensidade segura para cada pessoa." },
    { t: "Trabalho, direção, viagens e vida íntima", p: "Cada atividade tem seu tempo, que depende da cirurgia, do trabalho e da recuperação. A volta é gradual e combinada com o médico." },
    { t: "Cuidar do coração todos os dias", p: "Controlar pressão, colesterol e diabetes, não fumar, tomar os remédios como foram receitados e cuidar do sono e do humor. Tristeza e medo depois da cirurgia são frequentes e também merecem tratamento." },
    { t: "Acompanhamento individual", p: "O cardiologista segue responsável pelo tratamento do coração. O médico prescritor avalia queixas como dor e insônia. Cannabis medicinal, quando indicada, pode interagir com remédios do coração, por isso nunca deve ser iniciada por conta própria." },
  ],
  alerta: "Dor no peito, falta de ar, desmaio, febre ou secreção na cicatriz: ligue 192 ou vá ao pronto-socorro.",
  aviso: "Conteúdo educativo. Não substitui a consulta nem as orientações do seu cirurgião.",

  servicosTitulo: "Exames e especialidades em Barueri",
  servicos: [
    "Consulta com médico prescritor: em breve", "Avaliação cardiológica: sob consulta", "Programa de reabilitação cardíaca: R$ 3.060", "Teste ergométrico: R$ 175", "Ergoespirometria: R$ 580",
    "Holter 24h: R$ 175", "MAPA 24h: R$ 175", "Eletrocardiograma (ECG): R$ 75", "Ecocardiograma transtorácico com Doppler colorido: R$ 250", "Ecocardiograma pediátrico: sob consulta", "Saúde do atleta e cardiologia esportiva", "Vacinas e imunização",
  ],
  bairrosTitulo: "Perto de você em Barueri e Alphaville",
  bairros: ["Alphaville", "Tamboré", "Vila São João", "Centro de Barueri", "Bethaville", "Aldeia de Barueri", "Jardim Belval", "Jardim Silveira", "Parque Imperial", "Boa Vista"],

  faqTitulo: "Perguntas frequentes",
  faq: [
    { q: "Como será minha vida depois da cirurgia cardíaca?", a: "A maioria das pessoas volta às atividades aos poucos, com acompanhamento do cardiologista, reabilitação supervisionada e controle de pressão, colesterol e diabetes. O tempo varia conforme a cirurgia e cada paciente." },
    { q: "Já posso marcar consulta presencial com médico prescritor?", a: "Ainda não. A consulta com médico prescritor em Barueri começa em breve. Os exames já podem ser agendados pela página da clínica." },
    { q: "Qual é o horário de atendimento?", a: "Segunda a sexta, das 8h30 às 18h; sábado, das 8h30 às 13h. Exames com hora marcada, pela página da clínica. A clínica não atende de 21/12/2026 a 04/01/2027." },
    { q: "A clínica atende quem mora em Alphaville e Tamboré?", a: "Sim. A 1Cor fica na Av. Henriqueta Mendes Guerra, 616, ao lado da estação Barueri da CPTM, e recebe pacientes de Alphaville, Tamboré e região." },
  ],
};

/** Perguntas da página da 1Cor: aparecem na tela e nos dados estruturados. */
export const CLINIC_FAQ = [
  { q: "Onde fica a Clínica 1Cor (UMCOR) em Barueri?", a: "Na Av. Henriqueta Mendes Guerra, 616, Vila São João, Barueri, SP, CEP 06402-215, ao lado da estação Barueri da CPTM e perto de Alphaville e Tamboré." },
  { q: "Já posso marcar consulta com médico prescritor em Barueri?", a: "Ainda não. Em breve: consulta com médico prescritor. Enquanto isso, você pode agendar exames nesta página ou consultar on-line." },
  { q: "Quais exames posso agendar e quanto custam?", a: "Eletrocardiograma R$ 75, teste ergométrico R$ 175, Holter 24h R$ 175, MAPA 24h R$ 175, ecocardiograma transtorácico com Doppler R$ 250 e ergoespirometria R$ 580. O exame é reservado pela internet e pago na clínica, no dia." },
  { q: "A clínica atende aos sábados?", a: "Sim. Segunda a sexta, das 8h30 às 18h; sábado, das 8h30 às 13h." },
  { q: "A 1Cor tem unidade em Alphaville?", a: "Sim, um consultório na Alameda Madeira, 258, sala 308. Os exames são feitos na unidade da Av. Henriqueta Mendes Guerra, 616." },
  { q: "A 1Cor aceita plano de saúde?", a: "O atendimento é particular." },
  { q: "Qual é o telefone da Clínica 1Cor?", a: "Telefone (11) 4208-7343 e WhatsApp (11) 98015-2762." },
];

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Mesmo conteúdo da tela, para quem lê o HTML sem JavaScript (buscadores). */
export function guiaStaticHtml(): string {
  const g = GUIA;
  return `<noscript><main><nav><a href="/">Início</a> › <a href="/presencial">Presencial</a></nav><h1>${esc(g.h1)}</h1><p>${esc(g.intro)}</p><p>${esc(g.cta)} <a href="${CLINIC_PATH}">Agende agora</a></p>` +
    `<section><h2>${esc(g.servicosTitulo)}</h2><ul>${g.servicos.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></section>` +
    `<section><h2>${esc(g.bairrosTitulo)}</h2><ul>${g.bairros.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></section>` +
    `<section><h2>${esc(g.faqTitulo)}</h2>${g.faq.map((x) => `<h3>${esc(x.q)}</h3><p>${esc(x.a)}</p>`).join("")}</section>` +
    `<section><h2>${esc(g.coracaoSecao)}</h2><h3>${esc(g.coracaoTitulo)}</h3>${g.coracao.map((x) => `<h4>${esc(x.t)}</h4><p>${esc(x.p)}</p>`).join("")}<p>${esc(g.alerta)}</p><p>${esc(g.aviso)}</p></section></main></noscript>`;
}

/** HTML da página da 1Cor para buscadores. */
export function clinicStaticHtml(h1: string): string {
  return `<noscript><main><nav><a href="/">Início</a> › <a href="/presencial">Presencial</a> › 1Cor (UMCOR)</nav><h1>${esc(h1)}</h1><p>${esc(GUIA.cta)} A unidade parceira fica ao lado da estação Barueri da CPTM, com cardiologia e exames do coração no mesmo endereço.</p>` +
    `<h2>Serviços e valores</h2><ul>${GUIA.servicos.map((x) => `<li>${esc(x)}</li>`).join("")}</ul><h2>${esc(GUIA.faqTitulo)}</h2>${CLINIC_FAQ.map((x) => `<h3>${esc(x.q)}</h3><p>${esc(x.a)}</p>`).join("")}` +
    `<ul>${TEMA_LINKS.map((t) => `<li><a href="${t.path}">${esc(t.name)}</a></li>`).join("")}</ul><p><a href="/presencial">Mapa da rede presencial</a> · <a href="/medicos-canabidiol/sao-paulo">Médicos em São Paulo</a></p></main></noscript>`;
}

export const faqLd = (faq: { q: string; a: string }[]) => ({ "@type": "FAQPage", mainEntity: faq.map((x) => ({ "@type": "Question", name: x.q, acceptedAnswer: { "@type": "Answer", text: x.a } })) });

/** /presencial: só as perguntas da própria página; os dados da clínica ficam na página dela. */
export const guiaJsonLd = (site: string): Record<string, unknown> => ({
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "CollectionPage", name: GUIA.h1, url: `${site}/presencial`, about: { "@id": `${site}${CLINIC_PATH}#clinica` } },
    faqLd(GUIA.faq),
  ],
});

export function clinicJsonLd(site: string): Record<string, unknown> {
  const hours = (days: string[], opens: string, closes: string) => ({ "@type": "OpeningHoursSpecification", dayOfWeek: days, opens, closes });
  const clinic = `${site}${CLINIC_PATH}#clinica`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "MedicalClinic", "@id": clinic, name: "Clínica 1Cor (UMCOR) Barueri / Alphaville", telephone: "+55 11 4208-7343", sameAs: ["https://umcorsaude.com.br/"], alternateName: ["Clínica 1Cor", "Clínica UMCOR", "Clínica Um Cor"],
        priceRange: "R$ 75–580", url: `${site}${CLINIC_PATH}`, image: `${site}/clinicas/1cor-barueri-1.webp`, medicalSpecialty: "Cardiovascular",
        address: { "@type": "PostalAddress", streetAddress: "Av. Henriqueta Mendes Guerra, 616, Vila São João", addressLocality: "Barueri", addressRegion: "SP", postalCode: "06402-215", addressCountry: "BR" },
        geo: { "@type": "GeoCoordinates", latitude: -23.5113, longitude: -46.8763 },
        openingHoursSpecification: [hours(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"], "08:30", "18:00"), hours(["Saturday"], "08:30", "13:00")],
        department: { "@type": "MedicalClinic", "@id": `${site}${CLINIC_PATH}#alphaville`, name: "Clínica 1Cor (UMCOR), Unidade Alphaville (consultório)", telephone: "+55 11 4208-7343", address: { "@type": "PostalAddress", streetAddress: "Alameda Madeira, 258, Sala 308, Alphaville", addressLocality: "Barueri", addressRegion: "SP", postalCode: "06454-010", addressCountry: "BR" } },
        areaServed: GUIA.bairros.map((name) => ({ "@type": "Place", name })),
      },
      ...([["Eletrocardiograma (ECG)", 75], ["Teste ergométrico", 175], ["Holter 24h", 175], ["MAPA 24h", 175], ["Ecocardiograma transtorácico com Doppler colorido", 250], ["Ergoespirometria", 580]] as const).map(([name, price]) => ({
        "@type": "Offer", price: price.toFixed(2), priceCurrency: "BRL", url: `${site}${CLINIC_PATH}`, offeredBy: { "@id": clinic }, itemOffered: { "@type": "MedicalTest", name },
      })),
      faqLd(CLINIC_FAQ),
    ],
  };
}
