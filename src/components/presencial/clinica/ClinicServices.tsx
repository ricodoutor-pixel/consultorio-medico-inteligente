import { useState } from "react";
import { Activity, Baby, ChevronRight, Dumbbell, Footprints, Gauge, HeartPulse, Medal, Sparkles, Stethoscope, Syringe, Watch, Wind, type LucideIcon } from "lucide-react";
import { isBookable, isPrebook, isSoon } from "@/components/presencial/ClinicBooking";
import { ExamPrep } from "@/components/presencial/ExamPrep";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { clinicPrice, pyrWhatsapp, type ClinicService, type PartnerClinic } from "@/data/partner-clinics";

/** Ícone pelo nome do serviço, para servir a qualquer clínica. */
const ICONS: [RegExp, LucideIcon][] = [
  [/pedi[aá]tric|infantil/i, Baby], [/ecocardio|ultrassom/i, HeartPulse], [/eletrocardio|ecg/i, Activity], [/ergoespiro|espirometria/i, Wind],
  [/ergom[eé]tric|esteira/i, Footprints], [/holter/i, Watch], [/mapa|press[aã]o/i, Gauge], [/reabilita|fisio/i, Dumbbell], [/atleta|esport/i, Medal], [/vacina|imuniza|enferm/i, Syringe], [/consulta|m[eé]dica/i, Stethoscope], [/est[eé]tica/i, Sparkles],
];
const iconOf = (name: string) => ICONS.find(([re]) => re.test(name))?.[1] ?? HeartPulse;

const order = (s: ClinicService, c: PartnerClinic) => (s.kind === "consulta" ? 0 : isBookable(s, c) ? 1 : s.price ? 2 : 3);
const day = (ymd: string) => ymd.split("-").reverse().join("/");

interface Props { clinic: PartnerClinic; onBook: (id: string) => void }

/** Agendar, quando há agenda; senão, falar com a Planta y Raiz. */
function Action({ s, clinic, onBook }: Props & { s: ClinicService }) {
  if (isBookable(s, clinic)) return <Button onClick={() => onBook(s.id)} aria-label={`Agendar ${s.name}`} className="relative h-11 w-full font-bold">{isPrebook(s, clinic) ? "Reservar" : "Agendar"}</Button>;
  return (
    <Button asChild variant="outline" className="relative h-11 w-full px-1 text-sm font-bold">
      <a href={pyrWhatsapp(`Olá, vim pelo site da Planta y Raiz e quero saber sobre: ${s.name}.`)} target="_blank" rel="noopener noreferrer" aria-label={`Falar sobre ${s.name} com a Planta y Raiz, pelo WhatsApp`}>Fale com a gente</a>
    </Button>
  );
}

/** Resumo do serviço: o que é, para quem é indicado, como funciona e o preparo. */
function ServiceDialog({ s, clinic, onBook, onClose }: Props & { s: ClinicService | null; onClose: () => void }) {
  if (!s) return null;
  const Icon = iconOf(s.name);
  const starts = isSoon(s, clinic) && s.from ? `Atendimento a partir de ${day(s.from)}. ${isPrebook(s, clinic) ? "Reserve já, sem pagar: a cobrança só vem depois da confirmação do médico." : "A agenda online abre depois da conferência do médico."}` : null;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[88dvh] max-w-lg overflow-y-auto">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent text-primary"><Icon size={22} aria-hidden /></span>
        <DialogTitle className="pr-6 text-xl font-black leading-tight">{s.name}</DialogTitle>
        <DialogDescription className="text-base text-muted-foreground">{s.about?.text ?? s.hint ?? "Fale com a Planta y Raiz para saber mais."}</DialogDescription>
        {s.about?.for?.length ? <div className="space-y-1"><h3 className="font-bold text-foreground">Para quem é indicado</h3><ul className="list-disc space-y-1 pl-5 text-muted-foreground">{s.about.for.map((x) => <li key={x}>{x}</li>)}</ul></div> : null}
        {s.about?.how?.length ? <div className="space-y-1"><h3 className="font-bold text-foreground">Como funciona</h3><ol className="list-decimal space-y-1 pl-5 text-muted-foreground">{s.about.how.map((x) => <li key={x}>{x}</li>)}</ol></div> : null}
        {s.prep?.length ? <div className="space-y-1"><h3 className="font-bold text-foreground">Como se preparar</h3><ExamPrep service={s} /></div> : null}
        {starts && <p className="font-semibold text-foreground">{starts}</p>}
        <p className="text-sm text-muted-foreground">A indicação depende da avaliação médica. Em caso de dor no peito ou falta de ar, ligue 192.</p>
        <div className="flex items-center gap-4"><p className="shrink-0 text-xl font-black tabular-nums text-foreground">{s.price ? clinicPrice(s.price) : "Sob consulta"}</p><Action s={s} clinic={clinic} onBook={(id) => { onClose(); setTimeout(() => onBook(id), 250); }} /></div>
      </DialogContent>
    </Dialog>
  );
}

export function ClinicServices({ clinic, onBook }: Props) {
  const [open, setOpen] = useState<ClinicService | null>(null);
  const services = [...clinic.services].sort((a, b) => order(a, clinic) - order(b, clinic));
  return (
    <>
      <ul className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4 lg:gap-4">
        {services.map((s) => {
          const Icon = iconOf(s.name);
          const hint = s.hint ?? (isPrebook(s, clinic) && s.from ? `A partir de ${day(s.from)}. Reserve sem pagar` : s.kind === "consulta" ? clinic.consultation_hours : s.prep?.length ? "Veja o preparo" : "");
          return (
            <li key={s.id} className="relative flex min-w-0 flex-col gap-1.5 rounded-2xl border border-border bg-card p-3 transition-shadow hover:shadow-md sm:gap-3 sm:p-4">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-primary sm:h-11 sm:w-11"><Icon size={20} aria-hidden /></span>
              <div className="flex-1 space-y-1">
                <h3 lang="pt-BR" className="hyphens-auto break-words text-[0.9rem] font-bold !leading-tight sm:text-base leading-snug text-foreground lg:text-lg">
                  <button type="button" onClick={() => setOpen(s)} className="text-left after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-primary">{s.name}</button>
                </h3>
                {hint && <p className="text-[0.8rem] leading-snug text-muted-foreground sm:text-sm">{hint}</p>}
                <p aria-hidden className="flex items-center text-[0.8rem] font-semibold text-primary sm:text-sm">Saiba mais <ChevronRight size={16} /></p>
              </div>
              <p className="text-base font-black tabular-nums sm:text-lg text-foreground">{s.price ? clinicPrice(s.price) : "Sob consulta"}</p>
              <Action s={s} clinic={clinic} onBook={onBook} />
            </li>
          );
        })}
      </ul>
      <ServiceDialog s={open} clinic={clinic} onBook={onBook} onClose={() => setOpen(null)} />
    </>
  );
}

/** Lista curta de serviços indicados para um público; cada um abre o resumo. */
export function ServiceLinks({ clinic, ids, onBook }: Props & { ids: string[] }) {
  const [open, setOpen] = useState<ClinicService | null>(null);
  const services = ids.map((id) => clinic.services.find((s) => s.id === id)).filter((s): s is ClinicService => Boolean(s));
  return (
    <>
      <ul className="divide-y divide-border border-t border-border">
        {services.map((s) => (
          <li key={s.id}><button type="button" onClick={() => setOpen(s)} className="flex min-h-11 w-full items-center justify-between gap-2 py-2 text-left font-semibold text-primary hover:underline">{s.name} <ChevronRight size={18} className="shrink-0" aria-hidden /></button></li>
        ))}
      </ul>
      <ServiceDialog s={open} clinic={clinic} onBook={onBook} onClose={() => setOpen(null)} />
    </>
  );
}
