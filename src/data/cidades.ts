// Páginas /medicos-canabidiol/<cidade> (03/12/2026, autorizado pelo Dr. Edilson).
// Só capitais e cidades com 2+ médicos APROVADOS e VISÍVEIS. Cidade = a informada pelo médico no
// cadastro (doctors_public.city em 03/12/2026). Cada página tem texto próprio.
// Cidades com 1 médico fora de capital ficam no rascunho: docs/CRESCIMENTO_GOOGLE_RASCUNHO_2026-12-03.md.
// src/lib/cidades.test.ts confere que todo médico listado continua aprovado e visível.

export interface CityPage {
  slug: string;
  name: string;
  uf: string;
  capital: boolean;
  /** ids dos cartões da vitrine (src/data/professionals.ts). */
  doctorIds: string[];
  intro: string[];
}

export const CITY_PAGES: CityPage[] = [
  {
    slug: "sao-paulo",
    name: "São Paulo",
    uf: "SP",
    capital: true,
    doctorIds: ["med-anderson-mikalauskas", "med-breno-boueri", "med-grace-conceicao"],
    intro: [
      "Três médicos com cadastro aprovado na Planta y Raiz informaram a capital paulista como cidade de atuação. Cada um tem áreas de atuação diferentes, listadas abaixo, para você comparar antes de escolher.",
      "Mesmo morando em São Paulo, você não precisa se deslocar: a consulta é por vídeo ou por chat, no horário que o médico abriu na agenda.",
    ],
  },
  {
    slug: "florianopolis",
    name: "Florianópolis",
    uf: "SC",
    capital: true,
    doctorIds: ["med-amir-hayel-ali", "med-luiz-medina"],
    intro: [
      "Em Florianópolis, dois médicos aprovados atendem pela plataforma. Os dois têm registro no CRM de Santa Catarina.",
      "A consulta é online: quem mora na Ilha, no continente ou em qualquer outro estado agenda do mesmo jeito.",
    ],
  },
  {
    slug: "joao-pessoa",
    name: "João Pessoa",
    uf: "PB",
    capital: true,
    doctorIds: ["med-alexandre-castro", "med-diego-cartaxo"],
    intro: [
      "Dois médicos aprovados informaram João Pessoa como cidade de atuação, ambos com registro no CRM da Paraíba.",
      "O atendimento é por telemedicina, então pacientes de outras cidades da Paraíba e de todo o Brasil também podem agendar.",
    ],
  },
  {
    slug: "natal",
    name: "Natal",
    uf: "RN",
    capital: true,
    doctorIds: ["med-ana-karoliny"],
    intro: [
      "Na capital do Rio Grande do Norte, uma médica aprovada atende pela Planta y Raiz, com registro no CRM do estado.",
      "Se preferir outro profissional, a lista completa tem médicos de vários estados, todos com atendimento online.",
    ],
  },
  {
    slug: "recife",
    name: "Recife",
    uf: "PE",
    capital: true,
    doctorIds: ["med-albert-machado"],
    intro: [
      "Um médico aprovado informou Recife como cidade de atuação na plataforma.",
      "A consulta acontece por vídeo ou por chat, sem deslocamento, para pacientes de Pernambuco e de qualquer lugar do país.",
    ],
  },
  {
    slug: "rio-de-janeiro",
    name: "Rio de Janeiro",
    uf: "RJ",
    capital: true,
    doctorIds: ["med-mariana-alves"],
    intro: [
      "No Rio de Janeiro, uma médica aprovada atende pela Planta y Raiz, com registro no CRM do estado.",
      "Você escolhe o horário na agenda dela e faz a consulta de casa, por vídeo ou por chat.",
    ],
  },
  {
    slug: "porto-alegre",
    name: "Porto Alegre",
    uf: "RS",
    capital: true,
    doctorIds: ["med-joao-pedro"],
    intro: [
      "Um médico aprovado informou Porto Alegre como cidade de atuação, com registro no CRM do Rio Grande do Sul.",
      "O atendimento é online: pacientes da capital, do interior gaúcho e de outros estados agendam pelo mesmo caminho.",
    ],
  },
  {
    slug: "brasilia",
    name: "Brasília",
    uf: "DF",
    capital: true,
    doctorIds: ["med-raissa-chagas"],
    intro: [
      "Em Brasília, uma médica aprovada atende pela plataforma, com registro no CRM do Distrito Federal.",
      "A consulta é por vídeo ou por chat, então moradores do Plano Piloto, das regiões administrativas e de outros estados podem agendar.",
    ],
  },
  {
    slug: "cuiaba",
    name: "Cuiabá",
    uf: "MT",
    capital: true,
    doctorIds: ["med-daniel-kobayashi"],
    intro: [
      "Um médico aprovado informou Cuiabá como cidade de atuação, com registro no CRM de Mato Grosso.",
      "Pela telemedicina, a distância não é obstáculo: a consulta é feita de casa, por vídeo ou por chat.",
    ],
  },
];

export const cityPageBySlug = (slug: string) => CITY_PAGES.find((c) => c.slug === slug);
export const cityPageForDoctor = (proId: string) => CITY_PAGES.find((c) => c.doctorIds.includes(proId));
