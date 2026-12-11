import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { marketSeries } from "@/lib/growth-projection";

const series = marketSeries();
const lastReal = series.filter((p) => !p.projected).at(-1)!.year;
// Linha cheia até o último ano medido; tracejada dali em diante.
const data = series.map((p) => ({ year: String(p.year), real: p.year <= lastReal ? p.revenueMi : null, proj: p.year >= lastReal ? p.revenueMi : null, projected: p.projected, value: p.revenueMi }));
const money = (v: number) => (v >= 1000 ? `R$ ${(v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} bi` : `R$ ${v.toLocaleString("pt-BR")} mi`);

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- formato do recharts
function Tip({ active, payload }: any) {
  const d = payload?.[0]?.payload as (typeof data)[number] | undefined;
  if (!active || !d) return null;
  return (
    <div className="rounded-xl border border-border bg-card px-4 py-3 shadow-xl">
      <p className="text-sm font-bold text-foreground">{d.year}: {money(d.value)}</p>
      <p className="text-xs text-muted-foreground">{d.projected ? "Projeção" : "Estimativa do ano"}</p>
    </div>
  );
}

/** Mercado brasileiro de cannabis medicinal, 2020–2030 (mesmos dados do gráfico da página inicial). */
export default function ClinicMarketChart() {
  const axis = { tickLine: false, axisLine: false, tick: { fill: "hsl(var(--muted-foreground))", fontSize: 12 } } as const;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id="clinicMarket" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.35} />
            <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0.03} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
        <XAxis dataKey="year" {...axis} />
        <YAxis {...axis} width={74} ticks={[0, 500, 1000, 1500, 2000]} tickFormatter={(v: number) => (v >= 1000 ? `R$ ${(v / 1000).toLocaleString("pt-BR")} bi` : `R$ ${v} mi`)} />
        <Tooltip content={<Tip />} />
        <Area type="monotone" dataKey="real" stroke="hsl(var(--primary))" strokeWidth={3} fill="url(#clinicMarket)" dot={{ r: 4, fill: "hsl(var(--primary))" }} isAnimationActive={false} />
        <Area type="monotone" dataKey="proj" stroke="hsl(var(--primary))" strokeWidth={3} strokeDasharray="7 6" fill="url(#clinicMarket)" fillOpacity={0.5} dot={{ r: 4, fill: "hsl(var(--card))", stroke: "hsl(var(--primary))", strokeWidth: 2, strokeDasharray: "0" }} isAnimationActive={false} />
      </AreaChart>
    </ResponsiveContainer>
  );
}
