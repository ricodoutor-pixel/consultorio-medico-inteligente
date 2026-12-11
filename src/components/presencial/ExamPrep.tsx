import type { ClinicService } from "@/data/partner-clinics";
import { cn } from "@/lib/utils";

/** Preparo do exame, com a fonte no rodapé. */
export function ExamPrep({ service, note, className }: { service: ClinicService; note?: string; className?: string }) {
  if (!service.prep?.length) return null;
  return (
    <div className={cn("space-y-2 text-left text-muted-foreground", className)}>
      {service.prep.length === 1 ? <p>{service.prep[0]}</p> : <ul className="list-disc space-y-1 pl-5">{service.prep.map((x) => <li key={x}>{x}</li>)}</ul>}
      {note && <p className="text-sm">{note}</p>}
    </div>
  );
}
