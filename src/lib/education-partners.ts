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
