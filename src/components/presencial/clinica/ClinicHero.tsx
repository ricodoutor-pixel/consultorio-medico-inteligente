import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, MessageCircle, Pause, Play, TrainFront } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ClinicImage, PartnerClinic } from "@/data/partner-clinics";
import { cn } from "@/lib/utils";
import { ClinicVoiceAgent } from "@/components/presencial/clinica/ClinicVoiceAgent";

const EVERY_MS = 5000;

interface Props { clinic: PartnerClinic; whatsapp: string; onBook: () => void }

/** Topo em tela cheia: fotos em fade, com troca a cada 5 s até a pessoa tocar. */
export function ClinicHero({ clinic, whatsapp, onBook }: Props) {
  const { page } = clinic;
  const hasDoctor = Boolean(clinic.doctor_name && clinic.doctor_crm);
  const pageSlides = (page.slides ?? []).filter((s) => !s.doctor || hasDoctor);
  const slides: ClinicImage[] = pageSlides.length ? pageSlides : clinic.photos.map((src) => ({ src, alt: clinic.name }));
  const [at, setAt] = useState(0);
  const [loaded, setLoaded] = useState(1);
  const [playing, setPlaying] = useState(() => !window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  // Só baixa a próxima foto depois que a página abriu.
  useEffect(() => {
    const t = setTimeout(() => setLoaded((n) => Math.max(n, Math.min(slides.length, at + 2))), 2500);
    return () => clearTimeout(t);
  }, [at, slides.length]);
  useEffect(() => {
    if (!playing || slides.length < 2) return;
    const t = setTimeout(() => setAt((n) => (n + 1) % slides.length), EVERY_MS);
    return () => clearTimeout(t);
  }, [playing, at, slides.length]);

  const go = (n: number) => {
    const next = (n + slides.length) % slides.length;
    setPlaying(false);
    setLoaded((l) => Math.max(l, next + 1));
    setAt(next);
  };
  const control = "flex h-11 w-11 items-center justify-center rounded-full bg-black/50 text-white transition-colors hover:bg-black/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white";

  return (
    <section
      aria-roledescription="carrossel" aria-label={`Fotos de ${clinic.name}`}
      className="relative isolate flex min-h-[calc(100svh-var(--site-header-height,72px)-4rem)] flex-col justify-end overflow-hidden bg-[hsl(158_60%_10%)] xl:min-h-[calc(100svh-var(--site-header-height,72px))] xl:justify-center"
    >
      <div className="absolute inset-0 -z-10" onPointerDown={() => setPlaying(false)}>
        {slides.slice(0, loaded).map((s, i) => (
          <picture key={s.src}>
            {s.mobile && <source media="(min-width: 768px)" srcSet={s.srcset ?? s.src} sizes="100vw" />}
            <img
              src={s.mobile ?? s.src} srcSet={s.mobile ? s.mobile_srcset : s.srcset} sizes="100vw" width={800} height={731}
              alt={i === at ? s.alt : ""} aria-hidden={i !== at} {...{ fetchpriority: i === 0 ? "high" : "low" }}
              className={cn("absolute inset-x-0 top-0 h-[70%] w-full object-cover transition-opacity duration-1000 md:h-full md:object-right", i === at ? "opacity-100" : "opacity-0")}
            />
          </picture>
        ))}
        <div aria-hidden className="absolute inset-0 bg-[linear-gradient(to_top,hsl(158_60%_10%)_38%,hsl(158_60%_10%/0.7)_55%,transparent_85%)] md:bg-[linear-gradient(to_right,hsl(158_60%_10%)_42%,hsl(158_60%_10%/0.6)_55%,transparent_75%)]" />
      </div>

      <div className="container pointer-events-none mx-auto max-w-6xl space-y-3 px-4 pb-3 pt-28 md:space-y-5 md:py-12 [&>*]:pointer-events-auto">
        {page.logo && (
          page.instagram_url && /^https:\/\//i.test(page.instagram_url) ? (
            <a
              href={page.instagram_url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Abrir Instagram oficial de ${clinic.name}`}
              title={`Instagram oficial — ${clinic.name}`}
              className="inline-block rounded-lg transition-transform hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <img src={page.logo.src} alt={page.logo.alt} width={333} height={100} className="h-10 w-auto rounded-lg bg-white px-2.5 py-1.5 md:h-12 md:px-3 md:py-2" />
            </a>
          ) : (
            <img src={page.logo.src} alt={page.logo.alt} width={333} height={100} className="h-10 w-auto rounded-lg bg-white px-2.5 py-1.5 md:h-12 md:px-3 md:py-2" />
          )
        )}
        <h1 className="max-w-xl text-balance text-xl font-black leading-tight tracking-tight text-white sm:text-3xl lg:text-4xl">{page.title || `${clinic.name} + Planta y Raiz`}</h1>
        {(page.badge || clinic.landmark) && (
          <p className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-sm font-bold text-[hsl(158_85%_20%)] md:px-4 md:py-2"><TrainFront size={18} aria-hidden /> {page.badge || clinic.landmark}</p>
        )}
        <div className="grid max-w-lg grid-cols-2 gap-2 md:gap-3">
          <Button onClick={onBook} className="h-12 bg-[hsl(152_80%_45%)] px-2 text-base font-black md:h-14 md:text-lg text-[hsl(158_60%_8%)] hover:bg-[hsl(152_80%_52%)]">Agendar</Button>
          <Button asChild variant="outline" className="h-12 gap-2 border-white bg-transparent px-2 text-base font-bold md:h-14 md:text-lg text-white hover:bg-white hover:text-[hsl(158_60%_8%)]"><a href={whatsapp} target="_blank" rel="noopener noreferrer"><MessageCircle size={20} /> <span><span className="sr-only">Fale com a Planta y Raiz pelo </span>WhatsApp</span></a></Button>
        </div>
        <ClinicVoiceAgent clinic={clinic} />
        {slides[at]?.doctor && <p className="font-bold text-white">{clinic.doctor_name} · Médico · {clinic.doctor_crm}</p>}
        {slides.length > 1 && (
          <div className="flex items-center gap-1">
            <button type="button" aria-label="Foto anterior" onClick={() => go(at - 1)} className={control}><ChevronLeft size={22} /></button>
            <div className="flex">
              {slides.map((s, i) => (
                <button key={s.src} type="button" aria-label={`Foto ${i + 1} de ${slides.length}`} aria-current={i === at} onClick={() => go(i)} className="flex h-11 w-8 items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">
                  <span className={cn("h-2.5 rounded-full bg-white transition-all", i === at ? "w-6" : "w-2.5 opacity-60")} />
                </button>
              ))}
            </div>
            <button type="button" aria-label="Próxima foto" onClick={() => go(at + 1)} className={control}><ChevronRight size={22} /></button>
            <button type="button" aria-label={playing ? "Pausar fotos" : "Passar fotos"} onClick={() => setPlaying((p) => !p)} className={control}>{playing ? <Pause size={18} /> : <Play size={18} />}</button>
          </div>
        )}
      </div>
    </section>
  );
}
