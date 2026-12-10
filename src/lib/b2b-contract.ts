import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type ContractKind = "medico" | "clinica";
export interface B2bContract { version: string; title: string; body: string }

/** Contrato vigente. `missing` = a tabela ainda não existe no banco (antes da migração). */
export function useB2bContract(kind: ContractKind, enabled = true) {
  return useQuery({
    queryKey: ["b2b-contract", kind],
    enabled,
    staleTime: 10 * 60_000,
    queryFn: async (): Promise<{ contract: B2bContract | null; missing: boolean }> => {
      const { data, error } = await (supabase as any).from("b2b_contracts")
        .select("version, title, body").eq("kind", kind).eq("active", true).order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (!error) return { contract: data, missing: false };
      if (["PGRST205", "42P01"].includes(error.code)) return { contract: null, missing: true };
      throw error;
    },
  });
}

export const contractPreview = (c: B2bContract) => c.body.replace("{{PARTE}}", "os dados informados neste formulário");

export async function downloadContractPdf(text: string, filename: string) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF();
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  const lines: string[] = doc.splitTextToSize(text, 170);
  const perPage = 52;
  const pages = Math.ceil(lines.length / perPage);
  for (let p = 0; p < pages; p++) {
    if (p) doc.addPage();
    doc.text(lines.slice(p * perPage, (p + 1) * perPage), 20, 20);
    doc.text(`${p + 1} de ${pages}`, 190, 290, { align: "right" });
  }
  doc.save(filename);
}
