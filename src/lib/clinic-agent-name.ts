import type { PartnerClinic } from "@/data/partner-clinics";

const ONE_COR_SLUG = "1cor-umcor-barueri-alphaville";

/**
 * Resolve o nome próprio da agente virtual de uma clínica parceira.
 * Cada clínica tem seu próprio nome salvo em `partner_clinics.page.agent_name`
 * (ou `clinic_ai_agents.agent_name`), mantendo "Enfª Brisa" exclusiva da Planta y Raiz.
 */
export function resolveClinicAgentName(input?: {
  slug?: string | null;
  pageAgentName?: string | null;
  whatsappAgentName?: string | null;
}): { shortName: string; fullTitle: string } {
  const candidates = [input?.pageAgentName, input?.whatsappAgentName];
  for (const raw of candidates) {
    const clean = String(raw ?? "")
      .replace(/^enf[ªa.]?\s*/i, "")
      .trim();
    if (clean && !/^assistente$/i.test(clean)) {
      return { shortName: clean, fullTitle: `Enfª ${clean}` };
    }
  }
  if (input?.slug === ONE_COR_SLUG) {
    return { shortName: "Clara", fullTitle: "Enfª Clara" };
  }
  return { shortName: "Brisa", fullTitle: "Enfª Brisa" };
}

export function clinicAgentFromRecord(clinic?: PartnerClinic | null) {
  return resolveClinicAgentName({
    slug: clinic?.slug,
    pageAgentName: clinic?.page?.agent_name,
  });
}
