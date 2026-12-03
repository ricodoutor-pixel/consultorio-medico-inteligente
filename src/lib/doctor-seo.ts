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

/** "25238/RS", "235755/SP • 3709/SE", "CRM-SP 12345" → "CRM-RS 25238" (o primeiro registro). */
const UFS = new Set("AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" "));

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
