/** Clínicas da rede presencial. Fonte oficial: tabela partner_clinics; esta cópia só aparece se a leitura falhar. */
export interface ClinicService {
  id: string;
  name: string;
  /** Sem tipo = só informativo, sem agendamento online. */
  kind?: "consulta" | "exame";
  /** Primeiro dia de atendimento (AAAA-MM-DD). */
  from?: string;
  /** Valor de referência em reais; sem valor = "sob consulta". */
  price?: number | null;
  /** Preparo do exame, um item por linha. */
  prep?: string[];
  /** Uma linha para o cartão. */
  hint?: string;
}

/** srcset: versões menores em WebP; mobile: imagem própria para celular. */
export interface ClinicImage { src: string; alt: string; srcset?: string; mobile?: string; mobile_srcset?: string }
export interface ClinicUnit { name: string; address: string; note?: string }

/** Conteúdo da página pública, cadastrado no painel. */
export interface ClinicPageContent {
  logo?: ClinicImage;
  title?: string;
  badge?: string;
  /** Carrossel do topo; sem ele, entram as fotos da clínica. */
  slides?: ClinicImage[];
  gallery?: ClinicImage[];
  highlights?: string[];
  /** Programa em destaque (ex.: reabilitação). */
  program?: { service_id?: string; title: string; text: string; items?: string[]; note?: string };
  whatsapp_text?: string;
  faq?: { q: string; a: string }[];
  units?: ClinicUnit[];
  /** Origem do preparo dos exames, com o telefone para dúvidas. */
  prep_note?: string;
}

export interface ClinicPharmacy {
  name: string;
  address?: string;
  phone?: string;
}

export interface ClinicContact { phone?: string; whatsapp?: string; email?: string; payment?: string; director?: string }

export interface PartnerClinic {
  id: string;
  name: string;
  slug: string;
  specialty: string;
  description: string;
  address: string;
  /** Papel da unidade na rede. */
  unit_label: string | null;
  public_contact: ClinicContact;
  /** Ponto de referência. */
  landmark: string | null;
  neighborhood: string;
  city: string;
  state: string;
  zip_code: string;
  latitude: number;
  longitude: number;
  opening_hours: string;
  photos: string[];
  services: ClinicService[];
  partner_pharmacies: ClinicPharmacy[];
  /** Sem CRM, o médico não aparece e a consulta fica "Em breve". */
  doctor_name: string | null;
  doctor_crm: string | null;
  doctor_photo: string | null;
  /** Áreas de atuação; "especialista" só com RQE (CFM). */
  doctor_areas: string | null;
  consultation_hours: string | null;
  consultation_price: number | null;
  /** Recesso, inclusive nas duas pontas (AAAA-MM-DD). */
  closed_from: string | null;
  closed_until: string | null;
  page: ClinicPageContent;
}

export const CLINIC_COLUMNS =
  "id,name,slug,unit_label,public_contact,specialty,description,address,landmark,neighborhood,city,state,zip_code,latitude,longitude,opening_hours,photos,services,partner_pharmacies,doctor_name,doctor_crm,doctor_photo,doctor_areas,consultation_hours,consultation_price,closed_from,closed_until,page";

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

export const FALLBACK_CLINICS: PartnerClinic[] = [
  {
    id: "1cor-barueri",
    name: "1Cor (UMCOR) — Unidade Barueri / Alphaville",
    slug: "1cor-umcor-barueri-alphaville",
    unit_label: "Primeira unidade parceira de atendimento presencial.",
    public_contact: {"phone":"(11) 4208-7343","whatsapp":"(11) 98015-2762","email":"recepcao@umcor.com.br","payment":"Atendimento particular (não aceita planos).","director":"Dr. Joezer Duarte Carvalho, CRM-SP 137467"},
    specialty: "Cardiologia clínica e esportiva",
    description: "Cardiologia e exames do coração em Barueri e Alphaville. Em breve: consulta com médico prescritor.",
    address: "Av. Henriqueta Mendes Guerra, 616",
    landmark: "Ao lado da estação Barueri da CPTM",
    neighborhood: "Vila São João",
    city: "Barueri",
    state: "SP",
    zip_code: "06402-215",
    latitude: -23.5113,
    longitude: -46.8763,
    opening_hours: "Segunda a sexta, das 8h30 às 18h; sábados, das 8h30 às 13h",
    photos: ["/clinicas/1cor-barueri-1.webp","/clinicas/1cor-barueri-2.webp","/clinicas/1cor-barueri-3.webp"],
    services: [
      { id: "consulta", name: "Consulta presencial com médico prescritor", price: 450, kind: "consulta", from: "2027-01-05" },
      { id: "ecg", hint: "Sem preparo. Chegue 15 min antes", name: "Eletrocardiograma (ECG)", price: 75, kind: "exame", prep: ["Sem preparo especial. Chegue 15 minutos antes."] },
      { id: "ergometrico", hint: "Não venha em jejum. Use tênis", name: "Teste Ergométrico", price: 175, kind: "exame", prep: ["Não venha em jejum. De manhã: suco, leite, bolacha ou pão. À tarde: almoço leve.","No dia, até o exame: sem café, chá, refrigerante, muito açúcar, álcool e cigarro.","Use roupa confortável e tênis. Mulheres: sutiã firme ou top. Cabelo preso.","Traga toalha de rosto, exames anteriores (teste e ECG) e a lista dos remédios dos últimos 5 dias.","Não suspenda remédios sem orientação médica.","Remarque se tiver febre, gripe, infecção, diarreia ou problema ortopédico que impeça caminhar.","Limite do aparelho: 120 kg."] },
      { id: "holter", hint: "24 horas com o aparelho", name: "Holter 24h", price: 175, kind: "exame", prep: ["Tome banho antes: não é possível tomar banho com o aparelho.","Evite café, chá verde, refrigerante e bebida alcoólica.","Não use creme ou pomada no peito.","Homens com muitos pelos no peito: depile a região.","Quem usa marca-passo: traga a carteirinha do aparelho."] },
      { id: "mapa", hint: "24 horas com o aparelho", name: "MAPA 24h", price: 175, kind: "exame", prep: ["Tome banho antes: não é possível tomar banho com o aparelho.","Não pratique atividade física nas 24 horas antes nem durante o uso.","Use roupa confortável, de manga curta e larga.","Homens: camisa abotoada na frente. Mulheres: evite vestido; prefira saia ou calça com blusa."] },
      { id: "ergoespirometria", hint: "Refeição leve antes", name: "Ergoespirometria", price: 580, kind: "exame", prep: ["Não venha em jejum: faça uma refeição leve.","Nas 24 horas antes: sem atividade física, álcool e cigarro. Durma bem na véspera.","Sem cafeína nas 2 horas antes.","Não use creme, pomada ou óleo no peito. Homens com muitos pelos no peito: depile.","Não use esmalte nas unhas."] },
      { id: "cardiologia", name: "Cardiologia clínica e esportiva" },
      { id: "reabilitacao", hint: "Programa completo", name: "Programa de reabilitação cardíaca", price: 3060 },
      { id: "atleta", name: "Saúde do atleta" },
      { id: "vacinas", name: "Vacinas e imunização" },
      { id: "eco-transtoracico", hint: "Sem preparo. Chegue 15 min antes", name: "Ecocardiograma transtorácico com Doppler colorido", price: 250, kind: "exame", prep: ["Sem preparo especial. Chegue 15 minutos antes."] },
      { id: "eco-pediatrico", hint: "Sem preparo", name: "Ecocardiograma pediátrico", prep: ["Sem preparo especial. Chegue 15 minutos antes."] },
    ],
    partner_pharmacies: [],
    doctor_name: "Dr. Pedro Moreira",
    // Enquanto o CRM estiver vazio, a consulta aparece como "Em breve", sem agendamento.
    doctor_crm: null,
    doctor_photo: "/clinicas/dr-pedro-moreira.webp",
    doctor_areas: "clínica geral e medicina integrativa",
    consultation_hours: "Segunda a sexta, das 10h às 17h, com 1 hora de almoço",
    consultation_price: 450,
    closed_from: "2026-12-21",
    closed_until: "2027-01-04",
    page: {
      logo: {
        src: "/clinicas/1cor/logo.webp",
        alt: "Logotipo da clínica 1Cor"
      },
      title: "1Cor + Planta y Raiz: cardiologia e exames do coração em Barueri e Alphaville",
      badge: "Ao lado da estação Barueri (CPTM)",
      slides: [
        {
          src: "/clinicas/1cor/banner-exames-1920.webp",
          srcset: "/clinicas/1cor/banner-exames-1280.webp 1280w, /clinicas/1cor/banner-exames-1920.webp 1920w",
          mobile: "/clinicas/1cor/banner-exames-celular-800.webp",
          mobile_srcset: "/clinicas/1cor/banner-exames-celular-480.webp 480w, /clinicas/1cor/banner-exames-celular-800.webp 800w",
          alt: "Profissional da 1Cor mede a pressão de paciente antes do teste na esteira"
        },
        {
          src: "/clinicas/1cor/banner-cardiologia-1920.webp",
          srcset: "/clinicas/1cor/banner-cardiologia-1280.webp 1280w, /clinicas/1cor/banner-cardiologia-1920.webp 1920w",
          mobile: "/clinicas/1cor/banner-cardiologia-celular-800.webp",
          mobile_srcset: "/clinicas/1cor/banner-cardiologia-celular-480.webp 480w, /clinicas/1cor/banner-cardiologia-celular-800.webp 800w",
          alt: "Casal correndo ao ar livre"
        },
        {
          src: "/clinicas/1cor/banner-reabilitacao-1920.webp",
          srcset: "/clinicas/1cor/banner-reabilitacao-1280.webp 1280w, /clinicas/1cor/banner-reabilitacao-1920.webp 1920w",
          mobile: "/clinicas/1cor/banner-reabilitacao-celular-800.webp",
          mobile_srcset: "/clinicas/1cor/banner-reabilitacao-celular-480.webp 480w, /clinicas/1cor/banner-reabilitacao-celular-800.webp 800w",
          alt: "Paciente com caneleiras faz exercício de reabilitação na 1Cor"
        },
        {
          src: "/clinicas/1cor/banner-vacinas-1920.webp",
          srcset: "/clinicas/1cor/banner-vacinas-1280.webp 1280w, /clinicas/1cor/banner-vacinas-1920.webp 1920w",
          mobile: "/clinicas/1cor/banner-vacinas-celular-800.webp",
          mobile_srcset: "/clinicas/1cor/banner-vacinas-celular-480.webp 480w, /clinicas/1cor/banner-vacinas-celular-800.webp 800w",
          alt: "Mãos com luvas preparam uma vacina"
        }
      ],
      gallery: [
        {
          src: "/clinicas/1cor/fachada-960.webp",
          srcset: "/clinicas/1cor/fachada-320.webp 320w, /clinicas/1cor/fachada-640.webp 640w, /clinicas/1cor/fachada-960.webp 960w",
          alt: "Fachada da clínica 1Cor (UMCOR) em Barueri, com o coração vermelho na parede"
        },
        {
          src: "/clinicas/1cor/medico-consultorio-1600.webp",
          srcset: "/clinicas/1cor/medico-consultorio-480.webp 480w, /clinicas/1cor/medico-consultorio-960.webp 960w, /clinicas/1cor/medico-consultorio-1600.webp 1600w",
          alt: "Médico da 1Cor no consultório"
        },
        {
          src: "/clinicas/1cor/teste-ergometrico-800.webp",
          srcset: "/clinicas/1cor/teste-ergometrico-320.webp 320w, /clinicas/1cor/teste-ergometrico-480.webp 480w, /clinicas/1cor/teste-ergometrico-800.webp 800w",
          alt: "Sala do teste ergométrico da 1Cor em Barueri"
        },
        {
          src: "/clinicas/1cor/reabilitacao-800.webp",
          srcset: "/clinicas/1cor/reabilitacao-320.webp 320w, /clinicas/1cor/reabilitacao-480.webp 480w, /clinicas/1cor/reabilitacao-800.webp 800w",
          alt: "Sala de reabilitação cardíaca da 1Cor"
        },
        {
          src: "/clinicas/1cor/placa-702.webp",
          srcset: "/clinicas/1cor/placa-320.webp 320w, /clinicas/1cor/placa-480.webp 480w, /clinicas/1cor/placa-702.webp 702w",
          alt: "Placa da clínica 1Cor na Av. Henriqueta Mendes Guerra, 616"
        }
      ],
      highlights: [
        "Desde 2010 · equipe formada no Incor",
        "Particular · Pix",
        "Sábados até 13h",
        "Responsável técnico: Dr. Joezer Duarte Carvalho (CRM-SP 137467)"
      ],
      program: {
        service_id: "reabilitacao",
        title: "Reabilitação cardíaca",
        text: "Programa de exercícios individualizado, com equipe de cardiologista, educador físico, fisioterapeuta, psicólogo e nutricionista.",
        items: [
          "Pessoas de risco cardiovascular moderado a alto",
          "Insuficiência coronariana ou cardíaca",
          "Pré e pós-transplante cardíaco e pós-operatório de cirurgia do coração",
          "Desmaio reflexo (disautonomia)",
          "Idosos com síndrome da fragilidade",
          "Pacientes oncológicos"
        ],
        note: "Início com liberação do cardiologista. Valor do programa: R$ 3.060."
      },
      whatsapp_text: "Olá, vim pelo site da Planta y Raiz e quero agendar um exame",
      faq: CLINIC_FAQ,
      units: [
        {
          name: "Unidade Barueri (exames)",
          address: "Av. Henriqueta Mendes Guerra, 616 – Vila São João, Barueri – SP, 06402-215",
          note: "Ao lado da estação Barueri da CPTM. Os exames são feitos aqui."
        },
        {
          name: "Unidade Alphaville (consultório)",
          address: "Alameda Madeira, 258 – Sala 308, Alphaville, Barueri – SP, 06454-010"
        }
      ],
      prep_note: "Fonte: orientações da 1Cor. Em caso de dúvida, fale com a clínica: (11) 4208-7343."
    },
  },
];

export const clinicFullAddress = (c: PartnerClinic) =>
  `${c.address} – ${c.neighborhood}, ${c.city} – ${c.state}, CEP ${c.zip_code}`;

/** "R$ 3.060" ou "R$ 75,50". */
export const clinicPrice = (v: number) => `R$ ${Number(v).toLocaleString("pt-BR", { minimumFractionDigits: Number.isInteger(Number(v)) ? 0 : 2 })}`;

/** Link do WhatsApp da própria clínica, com a mensagem pronta; null se ela não informou o número. */
export function clinicWhatsapp(c: PartnerClinic, text: string): string | null {
  const digits = (c.public_contact.whatsapp ?? "").replace(/\D/g, "");
  return digits.length >= 10 ? `https://wa.me/55${digits}?text=${encodeURIComponent(text)}` : null;
}

const safeImage = (u: unknown): u is string => typeof u === "string" && /^(https:\/\/|\/[^/\\])/.test(u);

const list = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

/** Conteúdo do painel: descarta imagem com endereço inseguro. */
function cleanPage(p: unknown): ClinicPageContent {
  if (!p || typeof p !== "object" || Array.isArray(p)) return {};
  const page = p as ClinicPageContent;
  const images = (v: unknown) => list<ClinicImage>(v).filter((i) => i && safeImage(i.src) && (!i.mobile || safeImage(i.mobile)));
  return {
    ...page, slides: images(page.slides), gallery: images(page.gallery), logo: safeImage(page.logo?.src) ? page.logo : undefined,
    highlights: list<string>(page.highlights), units: list<ClinicUnit>(page.units), faq: list<{ q: string; a: string }>(page.faq),
  };
}

/** Converte as linhas do banco, descartando o que não dá para pôr no mapa. */
export function normalizeClinics(rows: unknown): PartnerClinic[] {
  if (!Array.isArray(rows)) return [];
  return (rows as Partial<PartnerClinic>[])
    .filter((r) => r && r.id && r.name && Number.isFinite(r.latitude) && Number.isFinite(r.longitude))
    .map((r) => ({
      id: String(r.id),
      name: String(r.name),
      slug: r.slug ?? String(r.id),
      unit_label: r.unit_label || null,
      public_contact: r.public_contact && typeof r.public_contact === "object" ? r.public_contact : {},
      specialty: r.specialty ?? "",
      description: r.description ?? "",
      address: r.address ?? "",
      landmark: r.landmark || null,
      neighborhood: r.neighborhood ?? "",
      city: r.city ?? "",
      state: r.state ?? "",
      zip_code: r.zip_code ?? "",
      latitude: Number(r.latitude),
      longitude: Number(r.longitude),
      opening_hours: r.opening_hours ?? "",
      photos: Array.isArray(r.photos) ? r.photos.filter(safeImage) : [],
      services: Array.isArray(r.services) ? r.services : [],
      partner_pharmacies: Array.isArray(r.partner_pharmacies) ? r.partner_pharmacies : [],
      doctor_name: r.doctor_name || null,
      doctor_crm: r.doctor_crm || null,
      doctor_photo: safeImage(r.doctor_photo) ? r.doctor_photo : null,
      doctor_areas: r.doctor_areas || null,
      consultation_hours: r.consultation_hours || null,
      consultation_price: r.consultation_price == null ? null : Number(r.consultation_price),
      closed_from: r.closed_from || null,
      closed_until: r.closed_until || null,
      page: cleanPage(r.page),
    }));
}
