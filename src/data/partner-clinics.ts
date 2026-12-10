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
  /** Sem CRM, o médico não aparece e a consulta não é cobrada. */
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
}

export const CLINIC_COLUMNS =
  "id,name,slug,unit_label,public_contact,specialty,description,address,landmark,neighborhood,city,state,zip_code,latitude,longitude,opening_hours,photos,services,partner_pharmacies,doctor_name,doctor_crm,doctor_photo,doctor_areas,consultation_hours,consultation_price,closed_from,closed_until";

export const FALLBACK_CLINICS: PartnerClinic[] = [
  {
    id: "1cor-barueri",
    name: "1Cor (UMCOR) — Unidade Barueri / Alphaville",
    slug: "1cor-umcor-barueri-alphaville",
    unit_label: "Primeira unidade parceira de atendimento presencial.",
    public_contact: {"phone":"(11) 4208-7343","whatsapp":"(11) 98015-2762","email":"recepcao@umcor.com.br","payment":"Atendimento particular (não aceita planos).","director":"Dr. Joezer Duarte Carvalho, CRM-SP 137467"},
    specialty: "Cardiologia clínica e esportiva",
    description: "Médico prescritor presencial em Barueri/Alphaville, além de cardiologia e exames do coração no mesmo endereço.",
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
      { id: "ecg", name: "Eletrocardiograma (ECG)", price: 75, kind: "exame" },
      { id: "ergometrico", name: "Teste Ergométrico", price: 175, kind: "exame" },
      { id: "holter", name: "Holter 24h", kind: "exame" },
      { id: "mapa", name: "MAPA 24h", price: 175, kind: "exame" },
      { id: "ergoespirometria", name: "Ergoespirometria", price: 580, kind: "exame" },
      { id: "cardiologia", name: "Cardiologia clínica e esportiva" },
      { id: "reabilitacao", name: "Reabilitação cardíaca" },
      { id: "atleta", name: "Saúde do atleta" },
      { id: "vacinas", name: "Vacinas e imunização" },
      { id: "eco-transtoracico", name: "Ecocardiograma transtorácico" },
      { id: "eco-pediatrico", name: "Ecocardiograma pediátrico" },
    ],
    partner_pharmacies: [],
    doctor_name: "Dr. Pedro Moreira",
    // CRM-SP em transferência: enquanto vazio, a consulta é só reserva, sem cobrança.
    doctor_crm: null,
    doctor_photo: "/clinicas/dr-pedro-moreira.webp",
    doctor_areas: "clínica geral e medicina integrativa",
    consultation_hours: "Segunda a sexta, das 10h às 17h, com 1 hora de almoço",
    consultation_price: 450,
    closed_from: "2026-12-21",
    closed_until: "2027-01-04",
  },
];

export const clinicFullAddress = (c: PartnerClinic) =>
  `${c.address} – ${c.neighborhood}, ${c.city} – ${c.state}, CEP ${c.zip_code}`;

const safeImage = (u: unknown): u is string => typeof u === "string" && /^(https:\/\/|\/[^/\\])/.test(u);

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
    }));
}
