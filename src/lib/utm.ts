// Origem das visitas (UTM) — padrão oficial da Planta y Raiz (02/12/2026).
//
// Regras: só minúsculas, sem acento e sem espaço (letras, números, "_" e "-").
// Ao chegar com utm_source/utm_medium/utm_campaign, a origem é guardada por 90 dias
// no navegador e enviada junto com o cadastro (colunas utm_* em profiles).

export type Utm = { utm_source?: string; utm_medium?: string; utm_campaign?: string };

export const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign"] as const;
const STORAGE_KEY = "pyr_utm_v1";
const MAX_AGE_MS = 90 * 24 * 3_600_000;
export const SITE_ORIGIN = "https://plantayraiz.com.br";

/** Normaliza para o padrão: minúsculas, sem acento, espaços viram "_", só [a-z0-9_-], até 64. */
export function cleanUtmValue(value: unknown): string | undefined {
  const v = String(value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "_")
    .replace(/[^a-z0-9_-]/g, "")
    .slice(0, 64);
  return v || undefined;
}

export function readUtmFromSearch(search: string): Utm {
  const p = new URLSearchParams(search);
  const out: Utm = {};
  for (const k of UTM_KEYS) {
    const v = cleanUtmValue(p.get(k));
    if (v) out[k] = v;
  }
  return out;
}

/** Guarda a origem quando a visita chega com utm_source (a mais recente vale). */
export function captureUtmFromLocation(loc: { search: string } = window.location, now = Date.now()): Utm | null {
  const utm = readUtmFromSearch(loc.search);
  if (!utm.utm_source) return null;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...utm, at: now }));
  } catch {
    /* navegador sem armazenamento */
  }
  return utm;
}

/** Origem guardada (válida por 90 dias) ou objeto vazio. */
export function getStoredUtm(now = Date.now()): Utm {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (!raw || typeof raw !== "object" || now - Number(raw.at || 0) > MAX_AGE_MS) return {};
    const out: Utm = {};
    for (const k of UTM_KEYS) {
      const v = cleanUtmValue(raw[k]);
      if (v) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

/** Monta um link oficial com UTM no padrão. */
export function buildUtmUrl(path: string, source: string, medium: string, campaign: string, origin = SITE_ORIGIN): string {
  const url = new URL(path, origin);
  url.searchParams.set("utm_source", cleanUtmValue(source) ?? "");
  url.searchParams.set("utm_medium", cleanUtmValue(medium) ?? "");
  url.searchParams.set("utm_campaign", cleanUtmValue(campaign) ?? "");
  return url.toString();
}

/** Campanhas oficiais (source/medium/campaign). Brevo usa o nome da campanha. */
export const UTM_CAMPAIGNS = {
  instagram: { source: "instagram", medium: "social", campaign: "convite_medicos" },
  linkedin: { source: "linkedin", medium: "social", campaign: "convite_medicos" },
  facebook: { source: "facebook", medium: "social", campaign: "post_vantagens" },
  x: { source: "x", medium: "social", campaign: "convite_medicos" },
  whatsappBrisa: { source: "whatsapp", medium: "mensagem", campaign: "robo_brisa" },
} as const;

export function brevoUtm(campaignName: string) {
  return { source: "brevo", medium: "email", campaign: cleanUtmValue(campaignName) ?? "sem_nome" };
}

/** Links prontos para copiar e colar (cadastro de médicos e página inicial). */
export const READY_LINKS = {
  instagram_convite_medicos: buildUtmUrl("/cadastro-profissional", "instagram", "social", "convite_medicos"),
  linkedin_convite_medicos: buildUtmUrl("/cadastro-profissional", "linkedin", "social", "convite_medicos"),
  facebook_post_vantagens: buildUtmUrl("/cadastro-profissional", "facebook", "social", "post_vantagens"),
  x_convite_medicos: buildUtmUrl("/cadastro-profissional", "x", "social", "convite_medicos"),
  whatsapp_robo_brisa: buildUtmUrl("/", "whatsapp", "mensagem", "robo_brisa"),
  brevo_exemplo: buildUtmUrl("/cadastro-profissional", "brevo", "email", "convite_medicos_dezembro"),
} as const;
