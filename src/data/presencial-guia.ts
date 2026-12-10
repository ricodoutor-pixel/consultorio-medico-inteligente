/** Texto visível de /presencial e fonte do HTML estático e dos dados estruturados (src/lib/seo-routes.ts). */
export const CLINIC_PATH = "/presencial/1cor-umcor-barueri-alphaville";

export const GUIA = {
  h1: "Médico prescritor em Barueri e Alphaville, com atendimento presencial",
  intro:
    "A Clínica 1Cor (UMCOR, também procurada como Clínica Um Cor) fica ao lado da estação Barueri da CPTM. O paciente agenda pela internet, paga com Pix e é atendido com hora marcada.",
  cta: "Consulta presencial com médico prescritor de segunda a sexta, das 10h às 17h, a partir de 05/01/2027. Valor: R$ 450,00.",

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
    "Consulta com médico prescritor e avaliação para cannabis medicinal: R$ 450", "Avaliação cardiológica e reabilitação cardíaca", "Teste ergométrico: R$ 175", "Ergoespirometria: R$ 580",
    "Holter 24h: R$ 175", "MAPA 24h: R$ 175", "Eletrocardiograma (ECG): R$ 75", "Saúde do atleta e cardiologia esportiva", "Vacinas e imunização",
  ],
  bairrosTitulo: "Perto de você em Barueri e Alphaville",
  bairros: ["Alphaville", "Tamboré", "Vila São João", "Centro de Barueri", "Bethaville", "Aldeia de Barueri", "Jardim Belval", "Jardim Silveira", "Parque Imperial", "Boa Vista"],

  faqTitulo: "Perguntas frequentes",
  faq: [
    { q: "Como será minha vida depois da cirurgia cardíaca?", a: "A maioria das pessoas volta às atividades aos poucos, com acompanhamento do cardiologista, reabilitação supervisionada e controle de pressão, colesterol e diabetes. O tempo varia conforme a cirurgia e cada paciente." },
    { q: "Quanto custa a consulta presencial em Barueri?", a: "A consulta presencial com médico prescritor custa R$ 450,00, com agendamento e pagamento antecipado pela página da clínica." },
    { q: "Qual é o horário de atendimento?", a: "Consultas com hora marcada de segunda a sexta, das 10h às 17h, a partir de 05/01/2027. A clínica não atende de 21/12/2026 a 04/01/2027." },
    { q: "A clínica atende quem mora em Alphaville e Tamboré?", a: "Sim. A 1Cor fica na Av. Henriqueta Mendes Guerra, 616, ao lado da estação Barueri da CPTM, e recebe pacientes de Alphaville, Tamboré e região." },
    { q: "A consulta garante receita de cannabis medicinal?", a: "Não. A receita depende da avaliação do médico. Quando indicada, vale em todo o Brasil." },
  ],
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Mesmo conteúdo da tela, para quem lê o HTML sem JavaScript (buscadores). */
export function guiaStaticHtml(): string {
  const g = GUIA;
  return `<noscript><main><nav><a href="/">Início</a> › <a href="/presencial">Presencial</a></nav><h1>${esc(g.h1)}</h1><p>${esc(g.intro)}</p><p>${esc(g.cta)} <a href="${CLINIC_PATH}">Agende agora</a></p>` +
    `<section><h2>${esc(g.coracaoTitulo)}</h2>${g.coracao.map((x) => `<h3>${esc(x.t)}</h3><p>${esc(x.p)}</p>`).join("")}<p>${esc(g.alerta)}</p><p>${esc(g.aviso)}</p></section>` +
    `<section><h2>${esc(g.servicosTitulo)}</h2><ul>${g.servicos.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></section>` +
    `<section><h2>${esc(g.bairrosTitulo)}</h2><ul>${g.bairros.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></section>` +
    `<section><h2>${esc(g.faqTitulo)}</h2>${g.faq.map((x) => `<h3>${esc(x.q)}</h3><p>${esc(x.a)}</p>`).join("")}</section></main></noscript>`;
}

export function guiaJsonLd(site: string): Record<string, unknown> {
  const hours = (days: string[], opens: string, closes: string) => ({ "@type": "OpeningHoursSpecification", dayOfWeek: days, opens, closes });
  const clinic = `${site}${CLINIC_PATH}#clinica`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "MedicalClinic", "@id": clinic, name: "1Cor (UMCOR) Barueri / Alphaville", alternateName: ["Clínica 1Cor", "Clínica UMCOR", "Clínica Um Cor"],
        url: `${site}${CLINIC_PATH}`, image: `${site}/clinicas/1cor-barueri-1.webp`, medicalSpecialty: "Cardiovascular",
        address: { "@type": "PostalAddress", streetAddress: "Av. Henriqueta Mendes Guerra, 616, Vila São João", addressLocality: "Barueri", addressRegion: "SP", postalCode: "06402-215", addressCountry: "BR" },
        geo: { "@type": "GeoCoordinates", latitude: -23.5113, longitude: -46.8763 },
        openingHoursSpecification: [hours(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"], "08:30", "18:00"), hours(["Saturday"], "08:30", "13:00")],
        areaServed: GUIA.bairros.map((name) => ({ "@type": "Place", name })),
      },
      {
        "@type": "Offer", name: "Consulta presencial com médico prescritor", price: "450.00", priceCurrency: "BRL", validFrom: "2027-01-05",
        url: `${site}${CLINIC_PATH}`, offeredBy: { "@id": clinic },
      },
      { "@type": "FAQPage", mainEntity: GUIA.faq.map((x) => ({ "@type": "Question", name: x.q, acceptedAnswer: { "@type": "Answer", text: x.a } })) },
    ],
  };
}
