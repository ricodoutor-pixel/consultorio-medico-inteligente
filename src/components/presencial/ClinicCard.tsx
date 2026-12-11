import { ArrowRight, BadgeCheck, MapPin } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import type { PartnerClinic } from "@/data/partner-clinics";

/** Mesmo desenho do FarmaciaCard; o cartão inteiro leva à página da clínica. */
export function ClinicCard({ clinic: c }: { clinic: PartnerClinic }) {
  const photo = c.page.gallery?.[0]?.src ?? c.photos[0];
  const logo = c.page.logo;
  return (
    <Link
      to={`/presencial/${c.slug}`}
      className="group flex h-full w-full max-w-sm flex-col justify-between overflow-hidden rounded-3xl border border-border/60 bg-card shadow-xl transition hover:border-emerald-500/60 hover:shadow-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 motion-safe:hover:-translate-y-1"
    >
      <div>
        <div className="relative h-36 overflow-hidden bg-emerald-900">
          {photo && <img src={photo} alt="" className="absolute inset-0 h-full w-full object-cover" />}
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
          {logo && (
            <div className="absolute bottom-2 left-4 flex h-14 w-14 items-center justify-center rounded-xl border-2 border-emerald-500 bg-white p-1.5 shadow-2xl ring-2 ring-black/30">
              <img src={logo.src} alt={logo.alt} className="h-full w-full object-contain" />
            </div>
          )}
          <span className="absolute right-2.5 top-2.5 rounded-full border border-emerald-400/30 bg-emerald-700 px-2.5 py-1 text-[10px] font-bold text-white shadow-lg">Atendimento presencial</span>
        </div>
        <div className="px-4 pb-2 pt-5">
          <Badge className="border-emerald-600/30 bg-emerald-600/10 text-[10px] font-bold text-emerald-800 hover:bg-emerald-600/10"><BadgeCheck size={11} className="mr-1" /> Clínica parceira</Badge>
          <h2 className="mb-1 mt-2 line-clamp-2 text-base font-bold leading-tight text-foreground group-hover:text-emerald-700">{c.name}</h2>
          <p className="mb-3 flex items-center gap-1 text-xs text-muted-foreground"><MapPin size={11} className="shrink-0 text-emerald-700" /> {c.city}, {c.state}</p>
        </div>
      </div>
      <div className="px-4 pb-4 pt-1">
        <span className="flex h-11 w-full items-center justify-center rounded-xl bg-emerald-700 text-sm font-bold text-white shadow-md group-hover:bg-emerald-600">Agendamento <ArrowRight size={14} className="ml-1.5" /></span>
      </div>
    </Link>
  );
}
