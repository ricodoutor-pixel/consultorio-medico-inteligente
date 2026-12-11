import { Banknote, CalendarCheck, Dumbbell, FileCheck2, FileSignature, HeartPulse, Leaf, Megaphone, MessageCircle, Stethoscope, Users } from "lucide-react";
import { ClinicMarket } from "@/components/presencial/ClinicMarket";
import { Button } from "@/components/ui/button";
import { CLINIC_OFFER as o } from "@/data/clinic-offer";

const ICONS = [Stethoscope, CalendarCheck, Megaphone, MessageCircle, FileCheck2];
const AUDIENCE_ICONS = [Dumbbell, Users, HeartPulse, Leaf];
const H2 = "text-balance text-xl font-black leading-tight tracking-tight text-foreground md:text-2xl";

/** Proposta da Planta y Raiz para clínicas, abaixo dos cartões de /presencial. */
export function ClinicOffer({ onJoin }: { onJoin: () => void }) {
  return (
    <section aria-labelledby="para-clinicas" className="border-t border-border bg-muted">
      <div className="container mx-auto max-w-6xl space-y-10 px-4 py-10 pb-28 md:space-y-14 md:py-16 md:pb-28">
        <header className="max-w-3xl space-y-3">
          <h2 id="para-clinicas" className="text-balance text-2xl font-black leading-tight tracking-tight text-foreground md:text-4xl">{o.title}</h2>
          <p className="text-base text-muted-foreground md:text-lg">{o.intro}</p>
          <Button onClick={onJoin} className="h-12 w-full px-7 text-base font-bold sm:w-auto">{o.cta}</Button>
        </header>

        <ClinicMarket />

        <div className="space-y-5">
          <h3 className={H2}>{o.servicesTitle}</h3>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
            {o.services.map((s, i) => {
              const Icon = ICONS[i];
              return (
                <li key={s.t} className={`space-y-2 rounded-2xl border border-border bg-card p-5 ${i < 2 ? "lg:col-span-3" : "lg:col-span-2"}`}>
                  <Icon size={24} className="text-primary" aria-hidden />
                  <p className="font-bold text-foreground">{s.t}</p>
                  <p className="text-sm text-muted-foreground">{s.p}</p>
                  {s.extra && <p className="text-xs font-semibold text-primary">{o.extraLabel}</p>}
                </li>
              );
            })}
          </ul>
        </div>

        <div className="space-y-5">
          <h3 className={H2}>{o.audienceTitle}</h3>
          <ul className="grid gap-x-10 gap-y-6 sm:grid-cols-2">
            {o.audiences.map((a, i) => {
              const Icon = AUDIENCE_ICONS[i];
              return (
                <li key={a.t} className="flex gap-3">
                  <Icon size={24} className="mt-0.5 shrink-0 text-primary" aria-hidden />
                  <div className="space-y-1"><p className="font-bold text-foreground">{a.t}</p><p className="text-sm text-muted-foreground">{a.p}</p></div>
                </li>
              );
            })}
          </ul>
          <p className="text-foreground">{o.partnersText} <a href="mailto:contato@plantayraiz.com.br?subject=Parceria%20presencial" className="inline-block py-2 font-bold text-primary underline">{o.partnersCta}</a></p>
        </div>

        <div className="space-y-5 rounded-2xl border-2 border-primary bg-card p-5 md:p-8">
          <h3 className={`${H2} flex items-center gap-2`}><FileSignature size={24} className="shrink-0 text-primary" aria-hidden /> {o.contractTitle}</h3>
          <p className="max-w-3xl text-base text-foreground">{o.contractIntro}</p>
          <ul className="grid gap-x-10 gap-y-5 sm:grid-cols-2">
            {o.contract.map((c) => <li key={c.t} className="space-y-1"><p className="font-bold text-foreground">{c.t}</p><p className="text-sm text-muted-foreground">{c.p}</p></li>)}
          </ul>
        </div>

        <div className="grid gap-10 lg:grid-cols-2 lg:gap-14">
          <div className="space-y-5">
            <h3 className={`${H2} flex items-center gap-2`}><Banknote size={24} className="shrink-0 text-primary" aria-hidden /> {o.splitTitle}</h3>
            <div className="overflow-hidden rounded-2xl border border-border bg-card">
              <table className="w-full text-left text-sm text-foreground">
                <thead><tr className="border-b border-border">{o.splitHead.map((h) => <th key={h} scope="col" className={`px-2.5 py-3 font-bold sm:px-4 ${h === "Clínica" ? "bg-primary text-primary-foreground" : ""}`}>{h || <span className="sr-only">Atendimento</span>}</th>)}</tr></thead>
                <tbody>
                  {o.split.map((row, r) => (
                    <tr key={row[0]} className={r === 1 ? "border-b border-border" : ""}>
                      {row.map((v, i) => i === 0
                        ? <th key={i} scope="row" className={`px-2.5 py-2.5 sm:px-4 ${r % 2 ? "text-xs font-normal text-muted-foreground" : "font-bold"}`}>{v}</th>
                        : <td key={i} className={`whitespace-nowrap px-2.5 py-2.5 sm:px-4 ${i === 1 ? "bg-primary/10" : ""} ${r % 2 ? "text-xs text-muted-foreground" : "text-lg font-black"}`}>{v}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">{o.splitNotes.map((n) => <li key={n}>{n}</li>)}</ul>
          </div>

          <div className="space-y-5">
            <h3 className={H2}>{o.stepsTitle}</h3>
            <ol className="space-y-4">
              {o.steps.map((s, i) => (
                <li key={s.t} className="flex gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">{i + 1}</span>
                  <div><p className="font-bold text-foreground">{s.t}</p><p className="text-sm text-muted-foreground">{s.p}</p></div>
                </li>
              ))}
            </ol>
            <Button onClick={onJoin} className="h-12 w-full px-7 text-base font-bold sm:w-auto">{o.cta}</Button>
          </div>
        </div>
      </div>
    </section>
  );
}
