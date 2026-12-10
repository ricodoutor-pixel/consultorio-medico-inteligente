import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { todaySP } from "@/lib/clinic-report";
import { formatBRL } from "@/lib/pricing";

interface Row { code: string; service_name: string; paid_at: string; gross: number; clinic_amount: number | null; situation: string }

const SITUATION: Record<string, string> = {
  aguardando: "Aguarda o atendimento", a_repassar: "A receber", repassado: "Já repassado", na_clinica: "Pago na clínica", acertado: "Pago na clínica, já acertado", devolvido: "Devolvido ao paciente", remarcar: "Remarcar paciente",
};

/** Soma a parte da clínica por situação; devoluções e conflitos ficam de fora. */
export function financeTotals(rows: Row[]) {
  const sum = (list: Row[], k: "gross" | "clinic_amount") => list.reduce((s, r) => s + Number(r[k] ?? 0), 0);
  const of = (s: string) => rows.filter((r) => r.situation === s);
  return {
    received: sum(rows.filter((r) => !["devolvido", "remarcar", "na_clinica", "acertado"].includes(r.situation)), "gross"),
    atClinic: sum(rows.filter((r) => ["na_clinica", "acertado"].includes(r.situation)), "gross"),
    waiting: sum(of("aguardando"), "clinic_amount"),
    due: sum(of("a_repassar"), "clinic_amount"),
    paid: sum(of("repassado"), "clinic_amount"),
  };
}

const lastDay = (ym: string) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).toISOString().slice(0, 10);

export function ClinicFinance({ clinicId }: { clinicId: string }) {
  const [month, setMonth] = useState(() => todaySP().slice(0, 7));
  const move = (n: number) => setMonth(new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + n, 1)).toISOString().slice(0, 7));
  const q = useQuery({
    queryKey: ["clinic-finance", clinicId, month],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("clinic_finance", { _clinic: clinicId, _from: `${month}-01`, _to: lastDay(month) });
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });
  const t = q.data && financeTotals(q.data);
  const label = new Date(`${month}-15T12:00:00Z`).toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Button variant="outline" size="icon" aria-label="Mês anterior" onClick={() => move(-1)}><ChevronLeft size={18} /></Button>
        <h2 className="min-w-44 text-center text-xl font-black text-foreground">{label}</h2>
        <Button variant="outline" size="icon" aria-label="Próximo mês" onClick={() => move(1)}><ChevronRight size={18} /></Button>
      </div>
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border bg-border md:grid-cols-4">
        {([["Recebido por Pix", t?.received], ["Clínica: aguarda atendimento", t?.waiting], ["Clínica: a receber", t?.due], ["Clínica: já repassado", t?.paid]] as const).map(([l, v]) => (
          <div key={l} className="bg-background p-5"><dt className="text-muted-foreground">{l}</dt><dd className="text-2xl font-black tabular-nums text-foreground">{v === undefined ? "—" : formatBRL(v)}</dd></div>
        ))}
      </dl>
      <p className="text-muted-foreground">Parte da clínica: 60% nos exames e 20% nas consultas com médico enviado pela Planta y Raíz. Pago direto na clínica neste mês: {t ? formatBRL(t.atClinic) : "—"}.</p>
      {q.isError ? <p role="alert" className="text-destructive">Não foi possível ler o financeiro. Tente de novo em instantes.</p>
        : q.isPending ? <p className="text-muted-foreground">Carregando</p>
        : !q.data.length ? <p className="py-6 text-muted-foreground">Nenhum pagamento neste mês.</p> : (
          <ul className="divide-y divide-border border-y border-border">
            {q.data.map((r) => (
              <li key={r.code} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-4">
                <div><p className="font-bold text-foreground">{r.service_name}</p><p className="text-sm text-muted-foreground">Código {r.code}, {r.situation === "na_clinica" || r.situation === "acertado" ? "atendido" : "pago"} em {new Date(r.paid_at).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</p></div>
                <div className="sm:text-right"><p className="font-bold tabular-nums text-foreground">{r.clinic_amount === null ? "Divisão a definir" : `${formatBRL(Number(r.clinic_amount))} de ${formatBRL(Number(r.gross))}`}</p><p className="text-sm text-muted-foreground">{SITUATION[r.situation] ?? r.situation}</p></div>
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}
