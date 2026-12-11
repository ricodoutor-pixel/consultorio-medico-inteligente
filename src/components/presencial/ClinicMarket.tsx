import { Suspense, lazy, useRef } from "react";
import { useInView } from "framer-motion";
import { CLINIC_OFFER as o } from "@/data/clinic-offer";
import { MARKET_SOURCE } from "@/lib/growth-projection";

const Chart = lazy(() => import("@/components/presencial/ClinicMarketChart"));

/** Gráfico do mercado para o dono da clínica; só baixa quando chega perto da tela. */
export function ClinicMarket() {
  const ref = useRef<HTMLDivElement>(null);
  const near = useInView(ref, { once: true, margin: "400px" });
  return (
    <figure className="space-y-5 rounded-2xl border border-border bg-card p-4 md:p-8">
      <figcaption className="space-y-2">
        <h3 className="text-balance text-xl font-black leading-tight tracking-tight text-foreground md:text-2xl">{o.marketTitle}</h3>
        <p className="max-w-3xl text-base text-muted-foreground">{o.marketText}</p>
      </figcaption>
      <dl className="grid gap-3 sm:grid-cols-3">
        {o.marketStats.map((s) => (
          <div key={s.label} className="flex flex-col-reverse rounded-xl bg-muted p-4">
            <dt className="text-sm text-muted-foreground">{s.label}</dt><dd className="text-2xl font-black text-primary">{s.value}</dd>
          </div>
        ))}
      </dl>
      <div ref={ref} role="img" aria-label={o.marketText} className="h-[280px] w-full md:h-[380px]">
        {near && <Suspense fallback={null}><Chart /></Suspense>}
      </div>
      <p className="text-sm text-muted-foreground">Linha cheia: estimativa de cada ano. Linha tracejada: projeção. Fonte: <a href={MARKET_SOURCE.url} target="_blank" rel="noopener noreferrer" className="underline">{MARKET_SOURCE.name}</a>; 2029 e 2030 são cálculo nosso, no mesmo ritmo.</p>
      <p className="text-sm font-semibold text-foreground">{o.marketNote}</p>
    </figure>
  );
}
