import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ReceiptButton } from "@/components/presencial/ReceiptButton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAccount } from "@/contexts/AccountContext";
import { supabase } from "@/integrations/supabase/client";
import { googleMapsLink } from "@/lib/clinic-route";
import { clinicAddress } from "../../../supabase/functions/_shared/clinic-receipt";

const STATUS: Record<string, string> = { paid: "Pago", done: "Realizado", reserved: "Reservado, sem pagamento", paid_conflict: "Remarcar com a equipe", refunded: "Devolvido" };

/** Painel do paciente: atendimentos presenciais, com o comprovante. Some quando não há nenhum. */
export function MyClinicBookings() {
  const { user } = useAccount();
  const q = useQuery({
    queryKey: ["my-clinic-bookings", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data, error } = await (supabase.from("clinic_bookings" as any) as any)
        .select("id, code, service_name, scheduled_at, status, partner_clinics(name, slug, address, neighborhood, city, state, zip_code)")
        .eq("patient_id", user!.id).in("status", Object.keys(STATUS)).order("scheduled_at", { ascending: false }).limit(20);
      if (error) throw error;
      return data as any[];
    },
  });
  // O link do aviso (#agendamentos) chega antes da lista: rola quando ela aparece.
  const ready = Boolean(q.data?.length);
  useEffect(() => {
    if (ready && window.location.hash === "#agendamentos") document.getElementById("agendamentos")?.scrollIntoView();
  }, [ready]);
  if (!ready) return null;

  return (
    <section id="agendamentos" aria-labelledby="agendamentos-t" className="mb-6 scroll-mt-40 rounded-2xl border border-border bg-card p-4 md:p-6">
      <h2 id="agendamentos-t" className="text-xl font-black text-foreground">Meus agendamentos</h2>
      <ul className="divide-y divide-border">
        {q.data!.map((b) => (
          <li key={b.id} className="flex flex-col gap-3 py-4 last:pb-0 md:flex-row md:items-center md:justify-between">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2"><p className="font-bold text-foreground">{b.service_name}</p><Badge variant={b.status === "paid" ? "default" : "outline"}>{STATUS[b.status]}</Badge></div>
              <p className="text-foreground">{new Date(b.scheduled_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "2-digit", month: "long", hour: "2-digit", minute: "2-digit" })}</p>
              <p className="text-sm text-muted-foreground">{b.partner_clinics?.name}. Código {b.code}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {["paid", "done"].includes(b.status) && <ReceiptButton bookingId={b.id} />}
              {b.status === "paid" && b.partner_clinics && <Button asChild variant="outline" className="h-11"><a href={googleMapsLink(clinicAddress(b.partner_clinics))} target="_blank" rel="noopener noreferrer">Rota</a></Button>}
              {b.status === "paid" && b.partner_clinics && <Button asChild variant="outline" className="h-11"><Link to={`/presencial/${b.partner_clinics.slug}#preparo`}>Preparo</Link></Button>}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
