import { supabase } from "@/integrations/supabase/client";

/** Curso de um parceiro, como a página pública recebe (sem comissão nem cliques). */
export type EducationPartner = {
  code: string;
  name: string;
  course_name: string | null;
  course_url: string | null;
  logo_url: string | null;
  course_workload: string | null;
  is_free: boolean | null;
};

/** Linha do painel do administrador. */
export type AdminEducationPartner = EducationPartner & {
  partner_type: string;
  active: boolean;
  show_on_education_page: boolean;
  commission_note: string | null;
  education_clicks: number;
};

/** Só aceita links https; qualquer outro valor vira null e o cartão não é exibido. */
export function safeHttpsUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export function priceLabel(isFree: boolean | null | undefined): string | null {
  if (isFree === true) return "Gratuito";
  if (isFree === false) return "Pago";
  return null;
}

/** Normaliza a resposta da função pública; descarta cartões sem link https. */
export function toEducationPartners(data: unknown): EducationPartner[] {
  if (!Array.isArray(data)) return [];
  return data
    .map((row: any) => ({
      code: String(row?.code ?? ""),
      name: String(row?.name ?? ""),
      course_name: row?.course_name ? String(row.course_name) : null,
      course_url: safeHttpsUrl(row?.course_url),
      logo_url: safeHttpsUrl(row?.logo_url),
      course_workload: row?.course_workload ? String(row.course_workload) : null,
      is_free: typeof row?.is_free === "boolean" ? row.is_free : null,
    }))
    .filter((partner) => partner.code && partner.name && partner.course_url);
}

export async function fetchEducationPartners(): Promise<EducationPartner[]> {
  const { data, error } = await supabase.rpc("get_education_partners" as any);
  if (error) return [];
  return toEducationPartners(data);
}

/** Registra o clique sem bloquear a abertura do site do parceiro. */
export function trackEducationClick(code: string): void {
  // O construtor de consultas do Supabase só tem then(); catch() nele derruba a página.
  try {
    void supabase
      .rpc("track_partner_education_click" as any, { p_code: code } as any)
      .then(undefined, () => undefined);
  } catch {
    // o clique é só contagem; nunca impede abrir o curso
  }
}

/** Rascunho de um parceiro na tela do administrador (campos como strings de formulário). */
export type EducationPartnerDraft = {
  show: boolean;
  name: string;
  course_name: string;
  course_url: string;
  logo_url: string;
  course_workload: string;
  is_free: "" | "true" | "false";
  commission_note: string;
};

export function toEducationPartnerDraft(row: AdminEducationPartner): EducationPartnerDraft {
  return {
    show: row.show_on_education_page,
    name: row.name || "",
    course_name: row.course_name || "",
    course_url: row.course_url || "",
    logo_url: row.logo_url || "",
    course_workload: row.course_workload || "",
    is_free: row.is_free === true ? "true" : row.is_free === false ? "false" : "",
    commission_note: row.commission_note || "",
  };
}

/**
 * Parâmetros de admin_update_education_partner. A função grava todos os campos de uma vez
 * (campo em branco apaga o valor salvo), então sempre enviamos o rascunho inteiro, que parte
 * dos valores atuais do banco: ligar/desligar ou editar um campo nunca apaga os outros.
 */
export function buildEducationPartnerUpdate(code: string, draft: EducationPartnerDraft) {
  return {
    p_code: code,
    p_show: draft.show,
    p_name: draft.name,
    p_course_name: draft.course_name,
    p_course_url: draft.course_url,
    p_logo_url: draft.logo_url,
    p_course_workload: draft.course_workload,
    p_is_free: draft.is_free === "" ? null : draft.is_free === "true",
    p_commission_note: draft.commission_note,
  };
}

let publishedCheck: Promise<boolean> | null = null;

/** Se há ao menos um curso publicado (uma consulta por visita; erro conta como "não"). */
export function hasPublishedEducationPartners(): Promise<boolean> {
  if (!publishedCheck) {
    publishedCheck = fetchEducationPartners().then(
      (rows) => rows.length > 0,
      () => false,
    );
  }
  return publishedCheck;
}
