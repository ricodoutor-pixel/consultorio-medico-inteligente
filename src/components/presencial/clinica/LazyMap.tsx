import { lazy, Suspense, useEffect, useRef, useState } from "react";
import type { PartnerClinic } from "@/data/partner-clinics";

const Planner = lazy(() => import("@/components/presencial/ClinicRoutePlanner").then((m) => ({ default: m.ClinicRoutePlanner })));

/** O mapa é pesado: só carrega quando a pessoa chega perto dele. */
export function LazyMap(props: { clinic: PartnerClinic; clinics: PartnerClinic[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (!ref.current || near) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setNear(true), { rootMargin: "400px" });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [near]);
  const box = <div className="h-[34rem] rounded-2xl bg-muted lg:h-[26rem]" />;
  return <div ref={ref}>{near ? <Suspense fallback={box}><Planner {...props} /></Suspense> : box}</div>;
}
