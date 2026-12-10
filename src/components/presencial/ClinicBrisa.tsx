import { useEffect, useRef, useState } from "react";
import { Copy, FileDown, Loader2, MessageCircle, Send, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { buildAgendaText, buildClinicReport, parseReportRequest, REPORT_HELP, type ClinicPerformance } from "@/lib/clinic-report";
import { cn } from "@/lib/utils";

interface Msg { me?: boolean; text: string; report?: boolean }
const SHORTCUTS = ["Agenda de hoje", "Agenda de amanhã", "Relatório de hoje", "Esta semana", "Este mês"];

async function downloadPdf(text: string) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF();
  doc.setFontSize(12);
  doc.text(doc.splitTextToSize(`Planta y Raiz\n\n${text}`, 170), 20, 25);
  doc.save("relatorio-clinica.pdf");
}

export function ClinicBrisa({ clinicId, clinicName, agentName = "Enfª Brisa" }: { clinicId: string; clinicName: string; agentName?: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { if (open) end.current?.scrollIntoView({ block: "nearest" }); }, [msgs, open]);

  const ask = async (request: string) => {
    const t = request.trim();
    if (!t || busy) return;
    setText("");
    setMsgs((m) => [...m, { me: true, text: t }]);
    const period = parseReportRequest(t);
    if (!period) return setMsgs((m) => [...m, { text: REPORT_HELP }]);
    setBusy(true);
    if (/agenda|quem vem|quais pacientes|pacientes (de|do|da) /i.test(t)) {
      const { data: rows, error: e } = await (supabase as any).rpc("clinic_agenda", { _clinic: clinicId, _from: period.from, _to: period.to });
      setBusy(false);
      return setMsgs((m) => [...m, { text: e ? "Não consegui ler a agenda agora. Tente de novo em instantes." : buildAgendaText(period, rows ?? []) }]);
    }
    const { data, error } = await (supabase as any).rpc("clinic_performance", { _clinic: clinicId, _from: period.from, _to: period.to });
    setBusy(false);
    setMsgs((m) => [...m, error || !data
      ? { text: "Não consegui ler os dados agora. Tente de novo em instantes." }
      : { text: buildClinicReport(clinicName, period, data as ClinicPerformance), report: true }]);
  };

  if (!open) {
    return (
      <Button onClick={() => setOpen(true)} className="fixed bottom-24 right-4 z-50 h-14 gap-2 rounded-full px-5 font-bold shadow-lg xl:bottom-6">
        <MessageCircle size={20} /> Falar com {agentName}
      </Button>
    );
  }
  return (
    <section aria-label="Assistente da clínica" className="fixed inset-x-3 bottom-20 z-50 flex max-h-[70dvh] flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-2xl sm:left-auto sm:w-96 xl:bottom-6">
      <div className="flex items-center justify-between bg-primary py-1 pl-4 pr-1 text-primary-foreground">
        <p className="font-bold">{agentName}, assistente virtual</p>
        <Button variant="ghost" size="icon" aria-label="Fechar" onClick={() => setOpen(false)} className="text-primary-foreground hover:bg-black/10 hover:text-primary-foreground"><X size={20} /></Button>
      </div>
      <div className="flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
        <p className="w-fit max-w-[90%] rounded-2xl bg-muted px-4 py-2.5 text-sm text-foreground">Olá! Sou {agentName}, assistente virtual. Peça um relatório ou a agenda do dia.</p>
        {msgs.map((m, i) => (
          <div key={i} className={cn("w-fit max-w-[90%] rounded-2xl px-4 py-2.5 text-sm", m.me ? "ml-auto bg-primary text-primary-foreground" : "bg-muted text-foreground")}>
            <p className="whitespace-pre-line">{m.text}</p>
            {m.report && (
              <div className="mt-2 flex gap-2">
                <Button size="sm" variant="outline" className="gap-1" onClick={() => void downloadPdf(m.text).catch(() => toast.error("Não foi possível gerar o PDF."))}><FileDown size={14} /> PDF</Button>
                <Button size="sm" variant="outline" className="gap-1" onClick={() => void navigator.clipboard.writeText(m.text).then(() => toast.success("Relatório copiado."), () => toast.error("Não foi possível copiar."))}><Copy size={14} /> Copiar</Button>
              </div>
            )}
          </div>
        ))}
        {busy && <Loader2 size={18} className="animate-spin text-primary" aria-label="Preparando o relatório" />}
        <div ref={end} />
      </div>
      <div className="border-t border-border p-3">
        <div className="mb-2 flex gap-2 overflow-x-auto">
          {SHORTCUTS.map((s) => <Button key={s} size="sm" variant="outline" disabled={busy} className="shrink-0" onClick={() => void ask(s)}>{s}</Button>)}
        </div>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void ask(text); }}>
          <Input value={text} onChange={(e) => setText(e.target.value)} maxLength={200} placeholder="Peça um relatório" aria-label="Pedido para o assistente" className="text-base md:text-sm" />
          <Button type="submit" size="icon" disabled={busy || !text.trim()} aria-label="Enviar"><Send size={18} /></Button>
        </form>
      </div>
    </section>
  );
}
