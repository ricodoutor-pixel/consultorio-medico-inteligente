import { useState } from "react";
import { FileDown, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { downloadReceipt, RECEIPT_COLUMNS } from "@/lib/clinic-receipt";

/** Baixa o comprovante em PDF de um agendamento pago do próprio paciente. */
export function ReceiptButton({ bookingId, className }: { bookingId: string; className?: string }) {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const { data, error } = await (supabase.from("clinic_bookings" as any) as any).select(RECEIPT_COLUMNS).eq("id", bookingId).in("status", ["paid", "done"]).single();
      if (error) throw error;
      await downloadReceipt(data);
    } catch {
      toast.error("Não foi possível abrir o comprovante agora. Tente de novo.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button onClick={() => void run()} disabled={busy} className={className ?? "h-11 gap-2 font-bold"}>
      {busy ? <Loader2 size={18} className="animate-spin" aria-hidden /> : <FileDown size={18} aria-hidden />} Baixar comprovante
    </Button>
  );
}
