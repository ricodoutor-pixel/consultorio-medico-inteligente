// Texto do resultado no Google para a página de cada médico (/profissionais/:id), aprovado em 03/12/2026.
// Regras CFM: sem promessa de resultado, sem "melhor médico". Preços vêm da tabela oficial (src/lib/pricing.ts).
import { SERVICES, formatBRL } from "@/lib/pricing";

export const DOCTOR_TITLE_MAX = 60;
export const DOCTOR_DESC_MAX = 155;

const VIDEO = SERVICES.consulta_video.price;
const CHAT = SERVICES.consulta_chat.price;

/** Faixa de preço das consultas: "R$ 100–150". */
export const DOCTOR_PRICE_RANGE = `${formatBRL(Math.min(CHAT, VIDEO))}–${Math.max(CHAT, VIDEO)}`;

/** Nome com tratamento: mantém "Dr."/"Dra."/"Prof. Dr." já cadastrados; senão usa "Dr(a)." (sem adivinhar gênero). */
export function doctorDisplayName(name: string): string {
  const n = name.trim().replace(/\s+/g, " ");
  return /^(prof\.?(ª|a)?\s+)?dr(a|\(a\))?\.?\s/i.test(n) ? n : `Dr(a). ${n}`;
}

const UFS = new Set("AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" "));

/** "25238/RS", "235755/SP • 3709/SE", "CRM-SP 12345" → "CRM-RS 25238" (o primeiro registro). */
export function formatCrm(crm: string | undefined | null): string | null {
  if (!crm) return null;
  const s = crm.trim();
  // número (aceita "190.386" e dígito "135012-9") seguido de /UF ou -UF
  for (const m of s.matchAll(/(\d[\d.]{2,9}(?:-\d)?)\s*[/-]\s*([A-Z]{2})\b/gi)) {
    if (UFS.has(m[2].toUpperCase())) return `CRM-${m[2].toUpperCase()} ${m[1]}`;
  }
  const b = s.match(/CRM\s*[-/]?\s*([A-Z]{2})\s*[-/]?\s*(\d[\d.]{2,9})/i);
  if (b && UFS.has(b[1].toUpperCase())) return `CRM-${b[1].toUpperCase()} ${b[2]}`;
  return null;
}

/** Só endereços http(s) de Instagram ou site próprio entram no sameAs. */
export function safeSameAs(links: (string | null | undefined)[]): string[] {
  return links
    .map((l) => (l || "").trim())
    .filter((l) => /^https:\/\/[^\s"<>]+$/i.test(l))
    .filter((l, i, arr) => arr.indexOf(l) === i);
}

export interface DoctorSeoInput {
  name: string;
  specialty: string;
  crm?: string | null;
  url: string;
  image?: string;
  bio?: string;
  instagramUrl?: string | null;
  websiteUrl?: string | null;
  rating?: { value: number; count: number } | null;
}

export function buildDoctorTitle(name: string, specialty: string): string {
  const who = doctorDisplayName(name);
  const options = [
    `${who} — ${specialty} | Telemedicina Planta y Raiz`,
    `${who} | Telemedicina Planta y Raiz`,
    `${who} | Planta y Raiz`,
  ];
  return options.find((t) => t.length <= DOCTOR_TITLE_MAX) ?? options[options.length - 1];
}

export function buildDoctorDescription(name: string, crm?: string | null): string {
  const who = doctorDisplayName(name);
  const reg = formatCrm(crm);
  const head = `${who}${reg ? ` (${reg})` : ""} atende por telemedicina na Planta y Raiz.`;
  const prices = ` Consulta por vídeo ${formatBRL(VIDEO)}, por chat ${formatBRL(CHAT)}.`;
  const options = [`${head}${prices} Agende online.`, `${head}${prices}`, head];
  return options.find((d) => d.length <= DOCTOR_DESC_MAX) ?? head;
}

export function buildPhysicianJsonLd(d: DoctorSeoInput): Record<string, unknown> {
  const reg = formatCrm(d.crm);
  const sameAs = safeSameAs([d.instagramUrl, d.websiteUrl]);
  return {
    "@context": "https://schema.org",
    "@type": "Physician",
    "@id": `${d.url}#profile`,
    name: d.name,
    url: d.url,
    ...(d.image ? { image: d.image } : {}),
    ...(d.bio ? { description: d.bio } : {}),
    medicalSpecialty: d.specialty,
    ...(reg ? { identifier: { "@type": "PropertyValue", name: "CRM", value: reg } } : {}),
    priceRange: DOCTOR_PRICE_RANGE,
    availableService: { "@type": "MedicalProcedure", name: "Consulta online" },
    areaServed: { "@type": "Country", name: "BR" },
    address: { "@type": "PostalAddress", addressCountry: "BR" },
    ...(sameAs.length ? { sameAs } : {}),
    ...(d.rating && d.rating.count >= 5
      ? { aggregateRating: { "@type": "AggregateRating", ratingValue: d.rating.value, reviewCount: d.rating.count, bestRating: 5, worstRating: 1 } }
      : {}),
  };
}

// ---------------------------------------------------------------------------------------------
// Resumo do médico (topo da página, meta description e "description" do JSON-LD) — 03/12/2026.
// Só usa dados do cadastro. Vídeo e chat têm preço fixo cobrado pelo servidor (tabela oficial);
// o valor próprio do médico vale só para a Consulta Premium e não entra no resumo.
// Sem RQE não se cita especialidade (regra do CFM): usa "atua em" com as áreas informadas.
export const DOCTOR_SUMMARY_MAX = 300;

/** "RQE: 5416", "RQEs: 5874, 24753", "RQE 35641" → ["5416"] / ["5874","24753"]. */
export function extractRqe(...sources: (string | null | undefined)[]): string[] {
  const out: string[] = [];
  for (const s of sources) {
    if (!s) continue;
    const m = s.match(/RQEs?\s*(?:n[ºo°.]?\s*)?:?\s*([\d.,\s]+)/i);
    const raw = m ? m[1] : /^\s*[\d.]+\s*$/.test(s) ? s : "";
    for (const n of raw.split(/[,\s]+/)) {
      const v = n.replace(/\D/g, "");
      if (v && !out.includes(v)) out.push(v);
    }
  }
  return out;
}

/** Sem acento e minúsculo, para comparar textos. */
const plain = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

// Especialidades médicas reconhecidas (CFM). Sem RQE, nenhum desses nomes entra no resumo.
const CFM_SPECIALTY_WORDS = [
  "acupuntura", "alergia", "anestesiolog", "angiolog", "cardiolog", "cirurgia", "clinica medica", "coloproctolog",
  "dermatolog", "endocrinolog", "endoscopia", "gastroenterolog", "genetica medica", "geriatria", "ginecolog",
  "obstetricia", "hematolog", "homeopatia", "infectolog", "mastolog", "medicina de emergencia",
  "medicina de familia", "medicina do trabalho", "medicina do trafego", "medicina esportiva",
  "medicina fisica", "medicina intensiva", "medicina legal", "pericia medica", "medicina nuclear",
  "medicina preventiva", "nefrolog", "neurocirurgia", "neurolog", "nutrolog", "oftalmolog", "oncolog",
  "ortopedia", "otorrinolaringolog", "patolog", "pediatria", "pneumolog", "psiquiatria", "radiolog",
  "diagnostico por imagem", "radioterapia", "reumatolog", "urolog",
];
export const isCfmSpecialty = (area: string) => {
  const p = plain(area);
  return CFM_SPECIALTY_WORDS.some((w) => p.includes(w));
};

const AREA_JUNK = /\b(?:crmv?|cro|crp|crn|crefito)\b|\bregular\b|diploma|revalid|prescrit|\bsbec\b|\brqe|^(?:unifesp|usp)$/;

/** Limpa as áreas do cadastro: tira "(RQE ...)", registro, "Prescritor(a)" e selos. */
export function cleanPracticeAreas(areas: string[]): string[] {
  return areas
    .map((a) => a.replace(/\(\s*RQEs?[^)]*\)/gi, "").replace(/\s+/g, " ").trim())
    .filter((a) => a && !AREA_JUNK.test(plain(a)))
    .filter((a, i, arr) => arr.findIndex((b) => plain(b) === plain(a)) === i);
}

function joinPt(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} e ${items[items.length - 1]}`;
}

export interface DoctorSummaryInput {
  name: string;
  crm?: string | null;
  rqe?: string[];
  /** Especialidade do cadastro; só aparece quando há RQE. */
  specialty?: string | null;
  /** Áreas de atuação informadas (no máximo 3 entram). */
  areas?: string[];
}

export function buildDoctorSummary(d: DoctorSummaryInput): string {
  const who = doctorDisplayName(d.name);
  const reg = formatCrm(d.crm);
  const rqe = d.rqe ?? [];
  const regText = [reg, rqe.length ? `RQE ${rqe.join(", ")}` : null].filter(Boolean).join(", ");
  const cleaned = cleanPracticeAreas([...(d.areas ?? []), ...(d.specialty ? [d.specialty] : [])]);
  // Com RQE: a especialidade citada é a primeira área do cadastro que seja especialidade do CFM.
  const specialty = rqe.length ? cleaned.find(isCfmSpecialty) ?? null : null;
  const spec = specialty ? `, ${specialty}` : "";
  const areas = cleanPracticeAreas(d.areas ?? [])
    .filter((a) => (rqe.length ? true : !isCfmSpecialty(a)))
    .filter((a) => !specialty || plain(a) !== plain(specialty))
    .slice(0, 3);
  const prices = ` Consulta por vídeo ${formatBRL(VIDEO)} e por chat ${formatBRL(CHAT)}.`;
  const close = " Agende online, de qualquer lugar do Brasil.";
  const head = `${who}${spec}${regText ? ` (${regText})` : ""} atende por telemedicina na Planta y Raiz.`;
  for (let n = areas.length; n >= 0; n--) {
    const area = n ? ` Atua em ${joinPt(areas.slice(0, n))}.` : "";
    const s = `${head}${area}${prices}${close}`;
    if (s.length <= DOCTOR_SUMMARY_MAX) return s;
  }
  return `${head}${prices}`;
}

/** Meta description a partir do resumo: corta em frase/palavra até 155 caracteres. */
export function summaryToMetaDescription(summary: string): string {
  if (summary.length <= DOCTOR_DESC_MAX) return summary;
  const cut = summary.slice(0, DOCTOR_DESC_MAX);
  const lastDot = cut.lastIndexOf(". ");
  if (lastDot >= 80) return cut.slice(0, lastDot + 1);
  return `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

// ---------------------------------------------------------------------------------------------
// Profissionais sem CRM (CRMV, CRO, CRP, CRN, CREFITO) — 03/12/2026: nunca "médico" nem "CRM".
export function councilOfCategory(category: string): string | null {
  if (/veterin/i.test(category)) return "CRMV";
  if (/dentista/i.test(category)) return "CRO";
  if (/psicolog/i.test(category)) return "CRP";
  if (/nutri/i.test(category)) return "CRN";
  if (/fisio/i.test(category)) return "CREFITO";
  return null;
}

/** "CRMV-SP 06871" fica como está; "25238/RS" vira "CRO-RS 25238"; "06/142840/SP" vira "CRP-SP 06/142840". */
export function formatCouncilRegistration(council: string, raw: string | null | undefined): string | null {
  const s = (raw || "").trim();
  if (!s) return null;
  if (new RegExp(`^${council}\b`, "i").test(s)) return s.replace(/\s+/g, " ");
  const uf = s.match(/\/\s*([A-Z]{2})\s*$/)?.[1];
  const num = uf ? s.replace(/\s*\/\s*[A-Z]{2}\s*$/, "") : s;
  return uf ? `${council}-${uf} ${num}` : `${council} ${num}`;
}

export function buildProfessionalTitle(name: string): string {
  const n = name.replace(/\s+/g, " ").trim();
  const options = [`${n} | Telemedicina Planta y Raiz`, `${n} | Planta y Raiz`];
  return options.find((t) => t.length <= DOCTOR_TITLE_MAX) ?? options[1];
}

export function buildProfessionalDescription(name: string, council: string, raw: string | null | undefined): string {
  const n = name.replace(/\s+/g, " ").trim();
  const reg = formatCouncilRegistration(council, raw);
  const head = `${n}${reg ? ` (${reg})` : ""} atende por telemedicina na Planta y Raiz.`;
  const prices = ` Consulta por vídeo ${formatBRL(VIDEO)}, por chat ${formatBRL(CHAT)}.`;
  const options = [`${head}${prices} Agende online.`, `${head}${prices}`, head];
  return options.find((d) => d.length <= DOCTOR_DESC_MAX) ?? head;
}
