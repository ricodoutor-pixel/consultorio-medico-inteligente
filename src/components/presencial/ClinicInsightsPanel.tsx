import { useQuery } from "@tanstack/react-query";
import { BarChart3, Loader2, ShieldCheck } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";

const db = supabase as any;
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

interface Insights {
  daily: Array<{ day: string; scheduled: number; done: number; no_show: number; gross: number }>;
  by_service: Array<{ service: string; count: number; gross: number }>;
  reconciliation: {
    paid: number; paid_without_split: number; conflicts: number; refunded: number;
    split_to_transfer: number; split_transferred: number;
  };
}

/** Números da clínica nos últimos 30 dias e conferência de pagamentos (dados reais; "—" se indisponível). */
export function ClinicInsightsPanel({ clinicId }: { clinicId: string }) {
  const q = useQuery({
    queryKey: ["clinic-insights", clinicId],
    queryFn: async (): Promise<Insights> => {
      const { data, error } = await db.rpc("clinic_insights", { _clinic: clinicId });
      if (error) throw error;
      return data as Insights;
    },
  });

  if (q.isLoading) return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="animate-spin" size={14} /> Carregando números…</p>;
  if (q.isError || !q.data) return <p className="text-sm text-muted-foreground">Números indisponíveis agora (—). Tente de novo em instantes.</p>;

  const { daily, by_service, reconciliation: r } = q.data;
  const total = daily.reduce((a, d) => ({ s: a.s + d.scheduled, d: a.d + d.done, n: a.n + d.no_show, g: a.g + Number(d.gross) }), { s: 0, d: 0, n: 0, g: 0 });
  const max = Math.max(1, ...daily.map((d) => d.scheduled));
  const attendanceBase = total.d + total.n;
  const tiles = [
    { label: "Agendados (30 dias)", value: String(total.s) },
    { label: "Comparecimento", value: attendanceBase ? `${Math.round((total.d / attendanceBase) * 100)}%` : "—" },
    { label: "Faltas", value: String(total.n) },
    { label: "Faturamento bruto", value: brl(total.g) },
    { label: "Ticket médio", value: r.paid ? brl(total.g / r.paid) : "—" },
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {tiles.map((t) => (
          <Card key={t.label}><CardContent className="p-4"><p className="text-xs text-muted-foreground">{t.label}</p><p className="text-xl font-black">{t.value}</p></CardContent></Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><BarChart3 size={18} /> Agendamentos por dia</CardTitle>
          <CardDescription>Últimos 30 dias. Verde: realizados; vermelho: faltas; cinza: demais agendados.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex h-40 items-end gap-[3px]" role="img" aria-label="Gráfico de agendamentos por dia">
            {daily.map((d) => {
              const other = Math.max(0, d.scheduled - d.done - d.no_show);
              const h = (n: number) => `${(n / max) * 100}%`;
              return (
                <div key={d.day} className="flex h-full flex-1 flex-col justify-end" title={`${new Date(`${d.day}T12:00:00`).toLocaleDateString("pt-BR")}: ${d.scheduled} agendados, ${d.done} realizados, ${d.no_show} faltas`}>
                  <div className="bg-muted-foreground/30" style={{ height: h(other) }} />
                  <div className="bg-red-500/70" style={{ height: h(d.no_show) }} />
                  <div className="rounded-t-sm bg-emerald-500/80" style={{ height: h(d.done) }} />
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-base">Serviços mais procurados</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {by_service.length === 0 && <p className="text-sm text-muted-foreground">Sem agendamentos nos últimos 30 dias.</p>}
            {by_service.map((s) => (
              <div key={s.service} className="flex justify-between gap-2 text-sm"><span>{s.service}</span><span className="font-bold">{s.count} · {brl(Number(s.gross))}</span></div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base"><ShieldCheck size={18} /> Conferência de pagamentos</CardTitle>
            <CardDescription>Pagamentos confirmados pelo Mercado Pago comparados com a divisão registrada.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-1.5 text-sm">
            <p>Pagos (30 dias): <strong>{r.paid}</strong></p>
            <p className={r.paid_without_split ? "font-bold text-destructive" : ""}>Pagos sem divisão registrada: {r.paid_without_split}</p>
            <p className={r.conflicts ? "font-bold text-destructive" : ""}>Pagos com conflito de horário: {r.conflicts}</p>
            <p>Reembolsados (30 dias): {r.refunded}</p>
            <p>Parte da clínica a repassar: <strong>{brl(Number(r.split_to_transfer))}</strong></p>
            <p>Parte da clínica já repassada: {brl(Number(r.split_transferred))}</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
