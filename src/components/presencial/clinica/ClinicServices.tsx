import { Activity, Baby, Dumbbell, Footprints, Gauge, HeartPulse, Medal, Stethoscope, Syringe, Watch, Wind, type LucideIcon } from "lucide-react";
import { isBookable, isSoon } from "@/components/presencial/ClinicBooking";
import { Button } from "@/components/ui/button";
import { clinicPrice, clinicWhatsapp, type ClinicService, type PartnerClinic } from "@/data/partner-clinics";

/** Ícone pelo nome do serviço, para servir a qualquer clínica. */
const ICONS: [RegExp, LucideIcon][] = [
  [/pedi[aá]tric|infantil/i, Baby], [/ecocardio|ultrassom/i, HeartPulse], [/eletrocardio|ecg/i, Activity], [/ergoespiro|espirometria/i, Wind],
  [/ergom[eé]tric|esteira/i, Footprints], [/holter/i, Watch], [/mapa|press[aã]o/i, Gauge], [/reabilita|fisio/i, Dumbbell], [/atleta|esport/i, Medal], [/vacina|imuniza/i, Syringe], [/consulta/i, Stethoscope],
];
const iconOf = (name: string) => ICONS.find(([re]) => re.test(name))?.[1] ?? HeartPulse;

const order = (s: ClinicService, c: PartnerClinic) => (isBookable(s, c) ? 0 : s.price ? 1 : 2);

export function ClinicServices({ clinic, onBook }: { clinic: PartnerClinic; onBook: (id: string) => void }) {
  const services = clinic.services.filter((s) => !isSoon(s, clinic)).sort((a, b) => order(a, clinic) - order(b, clinic));
  return (
    <ul className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4 lg:gap-4">
      {services.map((s) => {
        const Icon = iconOf(s.name);
        const bookable = isBookable(s, clinic);
        const ask = bookable ? null : clinicWhatsapp(clinic, `Olá, vim pelo site da Planta y Raiz e quero saber sobre: ${s.name}.`);
        const hint = s.hint ?? (s.prep?.length ? "Veja o preparo" : "");
        return (
          <li key={s.id} className="flex min-w-0 flex-col gap-1.5 rounded-2xl border border-border bg-card p-3 sm:gap-3 sm:p-4">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-primary sm:h-11 sm:w-11"><Icon size={20} aria-hidden /></span>
            <div className="flex-1 space-y-1">
              <h3 lang="pt-BR" className="hyphens-auto break-words text-[0.9rem] font-bold !leading-tight sm:text-base leading-snug text-foreground lg:text-lg">{s.name}</h3>
              {hint && <p className="text-[0.8rem] leading-snug text-muted-foreground sm:text-sm">{hint}</p>}
            </div>
            <p className="text-base font-black tabular-nums sm:text-lg text-foreground">{s.price ? clinicPrice(s.price) : "Sob consulta"}</p>
            {bookable
              ? <Button onClick={() => onBook(s.id)} aria-label={`Agendar ${s.name}`} className="h-11 w-full font-bold">Agendar</Button>
              : ask && <Button asChild variant="outline" className="h-11 w-full px-1 text-sm font-bold"><a href={ask} target="_blank" rel="noopener noreferrer" aria-label={`${s.price ? "Pedir informações" : "Pedir orçamento"}: ${s.name}, pelo WhatsApp da clínica`}>{s.price ? "Pedir informações" : "Pedir orçamento"}</a></Button>}
          </li>
        );
      })}
    </ul>
  );
}
