// Médicos aprovados e visíveis que atendem cada condição (03/12/2026, Dr. Edilson).
// Critério: só as áreas que constam no cadastro do médico; nada é deduzido.
import { professionals } from "@/data/professionals";
import { publicPracticeAreas } from "@/lib/practice-areas";
import { isPublicProfessionalVisible } from "@/lib/public-professional-visibility";
import { formatCrm } from "@/lib/doctor-seo";

export const CONDITION_AREAS: Record<string, RegExp> = {
  insonia: /sono|ins[oô]nia/i,
  ansiedade: /ansiedade|sa[uú]de mental/i,
  autismo: /autis|\bTEA\b|neurodiverg/i,
  "dor-cronica": /\bdor\b|dores/i,
  "dor-neuropatica": /neurop[aá]t/i,
  fibromialgia: /fibromialg/i,
  parkinson: /parkinson/i,
  epilepsia: /epilep/i,
  alzheimer: /alzheimer|dem[eê]ncia/i,
};

export interface ConditionDoctor {
  id: string;
  name: string;
  registration: string | null;
}

/** Médicos (CRM) aprovados e visíveis com a área no cadastro; vazio quando ninguém tem. */
export function doctorsForCondition(slug: string): ConditionDoctor[] {
  const re = CONDITION_AREAS[slug];
  if (!re) return [];
  // Médico com dois cartões: junta as áreas e usa o primeiro cartão (o que está no sitemap).
  const byName = new Map<string, { first: (typeof professionals)[number]; areas: string[] }>();
  for (const p of professionals) {
    if (p.category !== "Médicos Prescritores" || !isPublicProfessionalVisible({ id: p.id, name: p.name, crm: p.crm })) continue;
    const entry = byName.get(p.name) ?? { first: p, areas: [] };
    entry.areas.push(...publicPracticeAreas(p.tags), ...(p.tags || []));
    byName.set(p.name, entry);
  }
  return [...byName.values()]
    .filter((e) => e.areas.some((a) => re.test(a)))
    .map(({ first: p }) => ({ id: p.id, name: p.name.replace(/\s+/g, " ").trim(), registration: formatCrm(p.crm) }));
}

/** Condições de um médico (para os links internos da página dele). */
export function conditionsForDoctor(proId: string): string[] {
  return Object.keys(CONDITION_AREAS).filter((slug) => doctorsForCondition(slug).some((d) => d.id === proId));
}
