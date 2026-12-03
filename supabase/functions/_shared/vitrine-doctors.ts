// Profissionais que robôs, chats e a Orientação Técnica podem citar (03/12/2026, Dr. Edilson):
// só APROVADOS no painel do admin e VISÍVEIS na vitrine, sempre com o link do cartão.
// Se a lista faltar, nenhum médico é citado e o paciente é convidado para a vitrine.
import { PUBLIC_PROFESSIONALS_DATA } from "./vitrine-doctors-data.ts";

export const SITE = "https://plantayraiz.com.br";

export type PublicProfessional = {
  id: string;
  name: string;
  council: "CRM" | "CRMV" | "CRO" | "CRP" | "CRN" | "CREFITO" | string;
  /** Números de registro no conselho (sem zeros à esquerda). */
  registry?: string[];
  areas: string[];
};

export const PUBLIC_PROFESSIONALS: PublicProfessional[] = PUBLIC_PROFESSIONALS_DATA;

/** Médicos (CRM), para pacientes humanos. */
export const PUBLIC_PHYSICIANS: PublicProfessional[] = PUBLIC_PROFESSIONALS.filter((p) => p.council === "CRM");

export const professionalLink = (id: string) => `${SITE}/profissionais/${id}`;

/** Cartão da vitrine correspondente a um cadastro do banco (pelo número do conselho), ou null. */
export function publicProfessionalByRegistry(crm: string | null | undefined, list: PublicProfessional[] = PUBLIC_PROFESSIONALS): PublicProfessional | null {
  const nums = (String(crm || "").match(/\d[\d.]*/g) || [])
    .map((n) => n.replace(/\D/g, "").replace(/^0+/, ""))
    .filter((n) => n.length >= 3);
  if (!nums.length) return null;
  return list.find((p) => (p.registry || []).some((r) => nums.includes(r))) ?? null;
}
export const VITRINE_URL = `${SITE}/profissionais`;

const plain = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const stripTitle = (n: string) =>
  plain(n)
    .replace(/^(?:(?:prof|profa|dr|dra|psic)\.?\s+)+/, "")
    .replace(/[^a-z\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

// Pessoas da equipe citadas pelo papel (supervisão técnica e fundador), não como médicos da vitrine.
const STAFF = ["suelen naves rodrigues", "edilson bezerra"];

/** Bloco do prompt: só esta lista; se vazia, nenhum nome e convite para a vitrine. */
export function referralPromptBlock(list: PublicProfessional[] = PUBLIC_PHYSICIANS): string {
  const rule =
    "REGRA OBRIGATÓRIA: só cite profissionais desta lista, com o nome exato e o link indicado. " +
    "NUNCA invente nome, CRM ou link de médico. Se nenhum servir ou a lista estiver vazia, não cite médico " +
    `nenhum e convide o paciente a escolher na vitrine: ${VITRINE_URL}`;
  if (!list.length) return `\n\n=== ENCAMINHAMENTO ===\n${rule}\nLista indisponível: não cite nenhum médico.`;
  const lines = list.map((p) => `• ${p.name}${p.areas.length ? ` (${p.areas.join(", ")})` : ""} - Link: ${professionalLink(p.id)}`);
  return `\n\n=== PROFISSIONAIS APROVADOS NA VITRINE PLANTA Y RAIZ ===\n${rule}\n${lines.join("\n")}`;
}

function isAllowedName(captured: string, list: PublicProfessional[]): boolean {
  const words = stripTitle(captured).split(" ").filter((w) => w.length > 2 && !["das", "dos"].includes(w));
  if (!words.length) return true;
  const names = [...list.map((p) => stripTitle(p.name)), ...STAFF];
  return names.some((n) => {
    const nw = n.split(" ");
    return nw[0] === words[0] && words.slice(1).every((w) => nw.includes(w));
  });
}

export const REFERRAL_FALLBACK = `Para escolher um médico, veja os profissionais aprovados na vitrine: ${VITRINE_URL}`;

// "Dr. Nome Sobrenome", "Dra. Nome de Sobrenome", "Prof. Dr. Nome", "Dr(a). Nome"
const NAME_RE = /(?:Prof\.?\s+)?(?:Dra|Dr\(a\)|Dr)\.?\s+([A-ZÀ-Ý][\p{L}'-]+(?:\s+(?:d[aeo]s?\s+)?[A-ZÀ-Ý][\p{L}'-]+){0,4})/gu;
const LINK_RE = /\/profissionais\/([A-Za-z0-9_-]+)/g;

/**
 * Filtro final (depois da IA): remove o parágrafo que cite médico fora da lista ou link de cartão
 * inválido e coloca, uma vez, o convite para a vitrine. Nome inventado nunca chega ao paciente.
 */
export function enforceProfessionalAllowlist(
  text: string,
  list: PublicProfessional[] = PUBLIC_PROFESSIONALS,
): { text: string; removed: string[] } {
  const ids = new Set(list.map((p) => p.id));
  const removed: string[] = [];
  let replaced = false;
  const kept = text.split(/\n{2,}/).flatMap((para) => {
    const badNames = [...para.matchAll(NAME_RE)].map((m) => m[0]).filter((full) => !isAllowedName(full, list));
    const badLinks = [...para.matchAll(LINK_RE)].map((m) => m[1]).filter((id) => !ids.has(id));
    if (!badNames.length && !badLinks.length) return [para];
    removed.push(...badNames, ...badLinks.map((l) => `/profissionais/${l}`));
    if (replaced) return [];
    replaced = true;
    return [REFERRAL_FALLBACK];
  });
  return { text: kept.join("\n\n"), removed };
}
