import { useEffect, useState } from "react";
import { CalendarDays, ChevronDown, Clock, HeartPulse, MessageCircle, MessagesSquare, Stethoscope, Wallet } from "lucide-react";
import { Link, useLocation, useParams, useSearchParams } from "react-router-dom";
import { Footer } from "@/components/Footer";
import { Navbar } from "@/components/Navbar";
import { ClinicBooking, isBookable } from "@/components/presencial/ClinicBooking";
import { ClinicGallery } from "@/components/presencial/clinica/ClinicGallery";
import { ClinicHero } from "@/components/presencial/clinica/ClinicHero";
import { ClinicServices, ServiceLinks } from "@/components/presencial/clinica/ClinicServices";
import { LazyMap } from "@/components/presencial/clinica/LazyMap";
import { ExamPrep } from "@/components/presencial/ExamPrep";
import { MyClinicVisit } from "@/components/presencial/MyClinicVisit";
import { Button } from "@/components/ui/button";
import { clinicFullAddress, pyrWhatsapp, type PartnerClinic } from "@/data/partner-clinics";
import { CLINIC_PATH, TEMA_LINKS } from "@/data/presencial-guia";
import { useLightPage } from "@/hooks/useLightPage";
import { usePartnerClinics } from "@/hooks/usePartnerClinics";
import { googleMapsLink, wazeLink } from "@/lib/clinic-route";
import { formatBRL, SERVICES } from "@/lib/pricing";
import { getPageSEO } from "@/lib/seo-config";
import { cn } from "@/lib/utils";

/** Consultas online: mesmos preços e mesmo pagamento da plataforma. */
const ONLINE = [
  { ...SERVICES.consulta_video, to: "/pagar/consulta-video" },
  { ...SERVICES.consulta_chat, to: "/pagar/consulta-chat" },
  { ...SERVICES.retorno_consulta, to: "/pagar/retorno" },
];

const br = (ymd: string) => ymd.split("-").reverse().join("/");

/** Aviso de recesso, enquanto ele não terminou. */
function closureNotice(c: PartnerClinic): string | null {
  if (!c.closed_from || !c.closed_until) return null;
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  return today <= c.closed_until ? `Sem atendimento de ${br(c.closed_from)} a ${br(c.closed_until)}.` : null;
}

const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

const TRUST_ICONS = [HeartPulse, Wallet, CalendarDays, Stethoscope];
const H2 = "text-balance text-[1.4rem] leading-tight md:text-3xl font-black tracking-tight text-foreground";

/** Modelo da página de qualquer clínica parceira: tudo vem do cadastro (partner_clinics). */
function ClinicPage({ clinic, clinics }: { clinic: PartnerClinic; clinics: PartnerClinic[] }) {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const { page, public_contact: contact } = clinic;
  const consult = clinic.services.find((s) => s.kind === "consulta" && isBookable(s, clinic));
  const [params] = useSearchParams();
  const [serviceId, setServiceId] = useState(() => params.get("servico") ?? "");
  const notice = closureNotice(clinic);
  const is1cor = CLINIC_PATH.endsWith(`/${clinic.slug}`);

  useEffect(() => {
    const known = getPageSEO(`/presencial/${clinic.slug}`);
    document.title = known.canonical.endsWith(clinic.slug) ? known.title : `${clinic.name} | Planta y Raiz`;
  }, [clinic]);

  // Veio do botão "Agendar" do mapa ou do aviso de preparo: desce até lá depois que a página abre no topo.
  const { hash } = useLocation();
  useEffect(() => {
    if (hash !== "#agendar" && hash !== "#preparo") return;
    const t = setTimeout(() => scrollTo(hash.slice(1)), 400);
    return () => clearTimeout(t);
  }, [hash]);

  // O botão flutuante entra depois do topo, que já tem o WhatsApp.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 300);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const book = (id: string) => {
    setServiceId(id);
    scrollTo("agendar");
  };

  const starts = consult?.from && consult.from > today ? consult.from : null;
  const whatsapp = pyrWhatsapp(page.whatsapp_text || "Olá, vim pelo site da Planta y Raiz e quero agendar um exame");
  const trust = page.highlights?.length ? page.highlights
    : [clinic.specialty, contact.payment, clinic.opening_hours, contact.director && `Responsável técnico: ${contact.director}`].filter((x): x is string => Boolean(x));
  const units = page.units?.length ? page.units : [{ name: clinic.name, address: clinicFullAddress(clinic), note: clinic.landmark ?? undefined }];
  const gallery = page.gallery?.length ? page.gallery : clinic.photos.map((src, i) => ({ src, alt: `${clinic.name}, foto ${i + 1}` }));
  const program = page.program?.title ? page.program : null;
  const guide = page.guide?.heading && page.guide?.items?.length ? page.guide : null;
  const askProgram = program && pyrWhatsapp(`Olá, vim pelo site da Planta y Raiz e quero saber sobre: ${program.title}.`);
  const contacts = ([[Clock, clinic.opening_hours], [Wallet, contact.payment]] as const).filter(([, v]) => v);

  return (
    <>
      <ClinicHero clinic={clinic} whatsapp={whatsapp} onBook={() => scrollTo("agendar")} />

      {trust.length > 0 && (
        <div className="border-b border-border bg-muted">
          <ul aria-label="Sobre a clínica" className="container mx-auto grid max-w-6xl grid-cols-2 gap-x-3 gap-y-3 px-4 py-4 md:gap-y-5 md:py-6 lg:grid-cols-4">
            {trust.map((x, i) => {
              const Icon = TRUST_ICONS[i % TRUST_ICONS.length];
              return <li key={x} className="flex items-start gap-2"><Icon size={20} className="shrink-0 text-primary" aria-hidden /><span className="text-[0.8rem] font-semibold md:text-sm leading-snug text-foreground">{x}</span></li>;
            })}
          </ul>
        </div>
      )}

      <div className="container mx-auto max-w-6xl space-y-10 px-4 py-7 pb-32 md:py-10 md:space-y-20 xl:pb-28">
        <MyClinicVisit clinic={clinic} />

        <section aria-labelledby="exames-t" className="space-y-5">
          <div>
            <h2 id="exames-t" className={H2}>Exames e serviços</h2>
            <p className="mt-1 text-muted-foreground">Nos serviços sem agendamento online, o valor é uma referência e precisa ser confirmado.</p>
          </div>
          <ClinicServices clinic={clinic} onBook={book} />
        </section>

        {Boolean(page.audiences?.length) && (
          <section aria-labelledby="publicos-t" className="space-y-5">
            <h2 id="publicos-t" className={H2}>Para quem é</h2>
            <ul className="grid gap-3 md:grid-cols-3 md:gap-4">
              {page.audiences!.map((a) => (
                <li key={a.title} className="space-y-3 rounded-2xl border border-border bg-muted p-4 md:p-5">
                  <h3 className="text-lg font-black leading-tight text-foreground">{a.title}</h3>
                  <p className="text-muted-foreground">{a.text}</p>
                  <ServiceLinks clinic={clinic} ids={a.service_ids} onBook={book} />
                </li>
              ))}
            </ul>
          </section>
        )}

        <section id="agendar" aria-labelledby="agendar-t" className="scroll-mt-40 space-y-5">
          <div>
            <h2 id="agendar-t" className={H2}>Agende seu horário</h2>
            {notice && <p className="mt-1 font-semibold text-primary">{notice}</p>}
          </div>
          <div className="rounded-2xl border border-border bg-card p-3 md:rounded-3xl shadow-[0_12px_40px_-16px_hsl(158_85%_26%/0.25)] md:p-8">
            <ClinicBooking clinic={clinic} serviceId={serviceId} onService={setServiceId} />
          </div>
        </section>

        {clinic.doctor_name && clinic.doctor_crm && (
          <section aria-labelledby="medico-t" className="grid gap-8 rounded-3xl bg-muted p-5 sm:grid-cols-[14rem_1fr] sm:items-center md:p-8">
            {clinic.doctor_photo && <img src={clinic.doctor_photo} alt={clinic.doctor_name} loading="lazy" className="aspect-square w-56 rounded-2xl object-cover" />}
            <div className="space-y-4">
              <h2 id="medico-t" className="text-2xl font-black tracking-tight text-foreground md:text-3xl">{clinic.doctor_name}</h2>
              <p className="font-semibold text-foreground">Médico · {clinic.doctor_crm}</p>
              {clinic.doctor_areas && <p className="max-w-prose text-lg text-muted-foreground">Atua em {clinic.doctor_areas}.</p>}
              <p className="max-w-prose text-muted-foreground">Consulta presencial com acompanhamento humanizado{starts ? `, a partir de ${br(starts)}` : ""}. {clinic.consultation_hours}. Quando há indicação médica, a receita digital vale em todo o Brasil.</p>
              {consult && <Button onClick={() => book(consult.id)} className="h-12 px-7 text-base font-bold">Agendar consulta, {formatBRL(Number(consult.price))}</Button>}
            </div>
          </section>
        )}

        {gallery.length > 0 && (
          <section aria-labelledby="galeria-t" className="space-y-5">
            <h2 id="galeria-t" className={H2}>Conheça a clínica</h2>
            <ClinicGallery images={gallery} />
          </section>
        )}

        <section id="chegar" aria-labelledby="chegar-t" className="scroll-mt-40 space-y-5">
          <h2 id="chegar-t" className={H2}>Como chegar</h2>
          <LazyMap clinic={clinic} clinics={clinics} />
          <ul className="grid gap-4 sm:grid-cols-2">
            {units.map((u) => (
              <li key={u.name} className="flex flex-col gap-3 rounded-2xl border border-border p-4 md:p-5">
                <div className="flex-1 space-y-1">
                  <h3 className="text-base font-bold text-foreground md:text-lg">{u.name}</h3>
                  <p className="text-muted-foreground">{u.address}</p>
                  {u.note && <p className="text-muted-foreground">{u.note}</p>}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="outline" asChild className="h-11"><a href={googleMapsLink(u.address)} target="_blank" rel="noopener noreferrer" aria-label={`Rota no Google Maps: ${u.name}`}>Google Maps</a></Button>
                  <Button variant="outline" asChild className="h-11"><a href={wazeLink(u.address)} target="_blank" rel="noopener noreferrer" aria-label={`Rota no Waze: ${u.name}`}>Waze</a></Button>
                </div>
              </li>
            ))}
          </ul>
          <ul className="flex flex-wrap gap-x-8 gap-y-2">
            {contacts.map(([Icon, v]) => <li key={v} className="flex min-h-11 items-center gap-2 text-foreground"><Icon size={20} className="shrink-0 text-primary" aria-hidden />{v}</li>)}
          </ul>
          <div className="space-y-3 rounded-2xl bg-muted p-4 md:p-5">
            <h3 className="text-base font-bold text-foreground md:text-lg">Fale com a Planta y Raiz</h3>
            <div className="grid gap-2 sm:grid-cols-2">
              <Button asChild className="h-12 gap-2 font-bold"><a href={whatsapp} target="_blank" rel="noopener noreferrer"><MessageCircle size={20} aria-hidden /> WhatsApp da Enfª Brisa</a></Button>
              <Button variant="outline" className="h-12 gap-2 font-bold" onClick={() => window.dispatchEvent(new CustomEvent("open-brisa-chat", { detail: { id: "paciente", label: "Paciente" } }))}><MessagesSquare size={20} aria-hidden /> Chat do site</Button>
            </div>
          </div>
        </section>

        {program && (
          <section aria-labelledby="programa-t" className="grid gap-5 rounded-2xl bg-[hsl(158_60%_10%)] p-5 md:rounded-3xl text-white md:grid-cols-2 md:gap-12 md:p-10">
            <div className="space-y-4">
              <h2 id="programa-t" className="text-[1.4rem] leading-tight md:text-3xl font-black tracking-tight">{program.title}</h2>
              <p className="md:text-lg">{program.text}</p>
              {program.note && <p className="font-bold">{program.note}</p>}
              {askProgram && <Button asChild className="h-12 bg-white px-7 text-base font-black text-[hsl(158_85%_20%)] hover:bg-white/90"><a href={askProgram} target="_blank" rel="noopener noreferrer">Fale com a Planta y Raiz</a></Button>}
            </div>
            {program.items?.length ? (
              <div className="space-y-3">
                <h3 className="text-base font-bold md:text-xl">Indicado para</h3>
                <ul className="list-disc space-y-1 pl-5 md:space-y-2">{program.items.map((x) => <li key={x}>{x}</li>)}</ul>
              </div>
            ) : null}
          </section>
        )}

        {guide && (
          <section id="vida-depois-cirurgia-cardiaca" aria-labelledby="guia-clinica-t" className="space-y-5 rounded-2xl border border-border bg-muted/40 p-5 md:rounded-3xl md:p-8">
            <div className="max-w-3xl space-y-2">
              <h2 id="guia-clinica-t" className={H2}>{guide.heading}</h2>
              <p className="text-sm text-muted-foreground md:text-base">{guide.intro}</p>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              {guide.items.map((item) => (
                <article key={item.title} className="space-y-1.5 rounded-2xl border border-border bg-background p-4">
                  <h3 className="text-base font-bold text-foreground">{item.title}</h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">{item.text}</p>
                </article>
              ))}
            </div>
            {guide.alert && (
              <p className="rounded-xl border border-amber-500/30 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-950 md:text-sm">
                {guide.alert}
              </p>
            )}
            {guide.note && <p className="text-xs text-muted-foreground">{guide.note}</p>}
          </section>
        )}

        {clinic.services.some((s) => s.prep?.length) && (
          <section id="preparo" aria-labelledby="preparo-t" className="max-w-3xl scroll-mt-40 space-y-4">
            <h2 id="preparo-t" className={H2}>Como se preparar</h2>
            <div className="divide-y divide-border border-y border-border">
              {clinic.services.filter((s) => s.prep?.length && s.kind).map((s) => (
                <details key={s.id} className="py-3">
                  <summary className="min-h-11 cursor-pointer py-2 font-semibold text-foreground">{s.name}</summary>
                  <ExamPrep service={s} note={clinic.page.prep_note} className="pt-2" />
                </details>
              ))}
            </div>
          </section>
        )}

        <section aria-labelledby="online-t" className="space-y-4">
          <div>
            <h2 id="online-t" className={H2}>Prefere sem sair de casa?</h2>
            <p className="mt-1 text-muted-foreground">Consulte online com os médicos da plataforma, com acompanhamento humanizado.</p>
          </div>
          <ul className="divide-y divide-border border-y border-border">
            {ONLINE.map((o) => (
              <li key={o.sku} className="flex items-center justify-between gap-4 py-3">
                <p className="font-semibold text-foreground">{o.name}</p>
                <div className="flex shrink-0 items-center gap-4">
                  <span className="tabular-nums text-foreground">{formatBRL(o.price)}</span>
                  <Button variant="outline" asChild className="h-11"><Link to={o.to} aria-label={`Pagar ${o.name}`}>Consultar</Link></Button>
                </div>
              </li>
            ))}
          </ul>
          <Link to="/profissionais" className="inline-block font-semibold text-primary hover:underline">Escolher o médico</Link>
        </section>

        {Boolean(page.faq?.length) && (
          <section aria-labelledby="faq-t" className="max-w-3xl space-y-4">
            <h2 id="faq-t" className={H2}>Perguntas frequentes</h2>
            <div className="divide-y divide-border border-y border-border">
              {page.faq!.map((x) => (
                <details key={x.q} className="group">
                  <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 py-2 md:min-h-14 md:py-3 text-foreground [&::-webkit-details-marker]:hidden"><h3 className="text-base font-bold md:text-lg">{x.q}</h3><ChevronDown size={20} className="shrink-0 text-primary transition-transform group-open:rotate-180" aria-hidden /></summary>
                  <p className="pb-4 text-muted-foreground">{x.a}</p>
                </details>
              ))}
            </div>
            {is1cor && <ul className="flex flex-wrap gap-x-6 gap-y-2">{TEMA_LINKS.map((t) => <li key={t.path}><Link to={t.path} className="inline-flex min-h-11 items-center font-semibold text-primary hover:underline">{t.name}</Link></li>)}</ul>}
          </section>
        )}

        {clinic.partner_pharmacies.length > 0 && (
          <section aria-labelledby="farmacias-t" className="space-y-4">
            <h2 id="farmacias-t" className="text-3xl font-black tracking-tight text-foreground">Farmácias parceiras na região</h2>
            <ul className="grid gap-3 sm:grid-cols-2">
              {clinic.partner_pharmacies.map((p) => (
                <li key={p.name} className="rounded-xl border border-border p-4">
                  <p className="font-semibold text-foreground">{p.name}</p>
                  {p.address && <p className="text-muted-foreground">{p.address}</p>}
                  {p.phone && <p className="text-muted-foreground">{p.phone}</p>}
                </li>
              ))}
            </ul>
            <p className="text-sm text-muted-foreground">Você pode comprar na farmácia que preferir. A receita não depende da escolha.</p>
          </section>
        )}
        <p className="border-t border-border pt-6 text-muted-foreground"><Link to="/presencial" className="inline-flex min-h-11 items-center font-semibold text-primary hover:underline">Mapa das clínicas</Link> · Trabalha nesta clínica? <Link to="/clinica/painel" className="inline-flex min-h-11 items-center font-semibold text-primary hover:underline">Entrar no painel</Link></p>
      </div>

      {scrolled && (
        <a href={whatsapp} target="_blank" rel="noopener noreferrer" aria-label="Fale com a Planta y Raiz pelo WhatsApp"
          className={cn("fixed right-3 z-30 flex h-12 w-12 md:right-4 md:h-14 md:w-14 items-center justify-center rounded-full bg-[hsl(152_80%_28%)] text-white shadow-xl transition-transform hover:scale-105 xl:bottom-6", serviceId ? "hidden xl:flex" : "bottom-[calc(5rem+env(safe-area-inset-bottom,0px))]")}>
          <MessageCircle size={26} aria-hidden />
        </a>
      )}
    </>
  );
}

export default function PresencialClinica() {
  useLightPage();
  const { slug } = useParams();
  const { clinics, loading } = usePartnerClinics();
  const clinic = clinics.find((c) => c.slug === slug);

  return (
    <div className="min-h-dvh bg-background">
      <Navbar />
      <div className="pt-16 md:pt-[72px]">
        {clinic ? (
          <ClinicPage key={clinic.slug} clinic={clinic} clinics={clinics} />
        ) : (
          <div className="container mx-auto space-y-4 px-4 py-24 text-center">
            <h1 className="text-2xl font-black text-foreground">{loading ? "Carregando a clínica" : "Clínica não encontrada"}</h1>
            {!loading && <Button asChild><Link to="/presencial">Ver o mapa das clínicas</Link></Button>}
          </div>
        )}
      </div>
      <Footer />
    </div>
  );
}
