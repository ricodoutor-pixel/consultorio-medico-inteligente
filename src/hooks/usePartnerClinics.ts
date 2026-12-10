import { useQuery } from "@tanstack/react-query";
import { CLINIC_COLUMNS, FALLBACK_CLINICS, normalizeClinics, type PartnerClinic } from "@/data/partner-clinics";
import { supabase } from "@/integrations/supabase/client";

/** Clínicas ativas. Com erro (tabela ainda não criada, sem internet) usa a cópia local. */
export function usePartnerClinics(): { clinics: PartnerClinic[]; loading: boolean } {
  const q = useQuery({
    queryKey: ["partner-clinics"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("partner_clinics" as any).select(CLINIC_COLUMNS).eq("status", "active").limit(500);
      return error ? FALLBACK_CLINICS : normalizeClinics(data);
    },
  });
  return { clinics: q.data ?? FALLBACK_CLINICS, loading: q.isPending };
}
