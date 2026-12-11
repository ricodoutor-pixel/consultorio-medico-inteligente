import { useEffect, useState } from "react";
import { ArrowLeft, Camera, Clock, Mail, MapPin, MessageCircle, Phone, Stethoscope, TrainFront, Wallet } from "lucide-react";
import { Link, useLocation, useParams } from "react-router-dom";
import { Footer } from "@/components/Footer";
import { Navbar } from "@/components/Navbar";
import { ClinicBooking, isBookable, isSoon } from "@/components/presencial/ClinicBooking";
import { ClinicRoutePlanner } from "@/components/presencial/ClinicRoutePlanner";
import { ExamPrep } from "@/components/presencial/ExamPrep";
import { MyClinicVisit } from "@/components/presencial/MyClinicVisit";
import { Button } from "@/components/ui/button";
import { clinicFullAddress, clinicWhatsapp, type PartnerClinic } from "@/data/partner-clinics";
import { CLINIC_FAQ, CLINIC_PATH, TEMA_LINKS } from "@/data/presencial-guia";
import { useLightPage } from "@/hooks/useLightPage";
import { usePartnerClinics } from "@/hooks/usePartnerClinics";
import { googleMapsLink, wazeLink } from "@/lib/clinic-route";
import { formatBRL, SERVICES } from "@/lib/pricing";
import { getPageSEO } from "@/lib/seo-config";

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

function ClinicPage({ clinic, clinics }: { clinic: PartnerClinic; clinics: PartnerClinic[] }) {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const bookable = clinic.services.filter((s) => isBookable(s, clinic));
  const consult = bookable.find((s) => s.kind === "consulta");
  const [serviceId, setServiceId] = useState(() => (consult ?? bookable[0])?.id ?? "");
  const notice = closureNotice(clinic);

  useEffect(() => {
    const known = getPageSEO(`/presencial/${clinic.slug}`);
    document.title = known.canonical.endsWith(clinic.slug) ? known.title : `${clinic.name} | Planta y Raiz`;
  }, [clinic]);

  // Veio do botão "Agendar" do mapa: desce até o agendamento depois que a página abre no topo.
  const { hash } = useLocation();
  useEffect(() => {
    if (hash !== "#agendar" && hash !== "#preparo") return;
    const t = setTimeout(() => scrollTo(hash.slice(1)), 400);
    return () => clearTimeout(t);
  }, [hash]);

  const book = (id: string) => {
    setServiceId(id);
    scrollTo("agendar");
  };

  const askClinic = (name: string) => clinicWhatsapp(clinic, `Olá, vim pelo site da Planta y Raiz e quero saber sobre: ${name}.`);
  const units = clinic.page.units ?? [];
  const photos = clinic.photos.slice(0, 3);
  const contact = clinic.public_contact;
  const digits = (p?: string) => (p ?? "").replace(/\D/g, "");
  const starts = consult?.from && consult.from > today ? consult.from : null;

  return (
    <div className="container mx-auto max-w-6xl space-y-16 px-4 py-6 pb-28">
      <MyClinicVisit clinic={clinic} />
      <header className="space-y-6">
        <Link to="/presencial" className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground"><ArrowLeft size={16} /> Mapa das clínicas</Link>
        <div className="grid gap-8 lg:grid-cols-[1fr_1.1fr] lg:items-center lg:gap-12">
          <div className="space-y-6">
            <h1 className="text-balance text-4xl font-black tracking-tight text-foreground md:text-5xl">{clinic.name}</h1>
            {clinic.unit_label && <p className="max-w-prose font-semibold text-primary">{clinic.unit_label}</p>}
            <p className="max-w-prose text-lg text-muted-foreground">{clinic.description || clinic.specialty}</p>
            <div className="flex flex-wrap gap-3">
              <Button onClick={() => scrollTo("agendar")} className="h-12 px-7 text-base font-bold">Agendar agora</Button>
              <Button variant="outline" onClick={() => scrollTo("chegar")} className="h-12 px-7 text-base font-bold">Como chegar</Button>
            </div>
          </div>
          {photos.length ? (
            <div className="grid grid-cols-2 gap-2">
              {photos.map((p, i) => (
                <img key={p} src={p} alt={CLINIC_PATH.endsWith(`/${clinic.slug}`) ? `${i === 1 ? "Placa" : "Fachada"} da clínica 1Cor (UMCOR) em Barueri, ao lado da estação da CPTM, foto ${i + 1}` : `${clinic.name}, foto ${i + 1}`} className={`w-full rounded-xl object-cover ${i === 0 ? "col-span-2 aspect-[16/9]" : photos.length === 2 ? "col-span-2 aspect-[16/9]" : "aspect-[4/3]"}`} />
              ))}
            </div>
          ) : (
            <div className="flex aspect-[16/9] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-muted/30 text-muted-foreground"><Camera size={28} /> Fotos em breve</div>
          )}
        </div>
        <dl className="grid gap-x-8 gap-y-5 border-y border-border py-6 sm:grid-cols-3">
          {([[MapPin, "Endereço", clinicFullAddress(clinic)], [TrainFront, "Referência", clinic.landmark], [Clock, "Atendimento", (consult && clinic.consultation_hours) || clinic.opening_hours]] as const)
            .filter(([, , v]) => v).map(([Icon, label, v]) => (
              <div key={label} className="flex gap-3">
                <Icon size={22} className="mt-0.5 shrink-0 text-primary" aria-hidden />
                <div><dt className="font-bold text-foreground">{label}</dt><dd className="text-muted-foreground">{v}</dd></div>
              </div>
            ))}
          {([[Phone, "Telefone", contact.phone, `tel:+55${digits(contact.phone)}`], [MessageCircle, "WhatsApp da clínica", contact.whatsapp, `https://wa.me/55${digits(contact.whatsapp)}`],
            [Mail, "E-mail", contact.email, `mailto:${contact.email}`], [Wallet, "Pagamento", contact.payment, ""], [Stethoscope, "Responsável técnico da clínica", contact.director, ""]] as const)
            .filter(([, , v]) => v).map(([Icon, label, v, href]) => (
              <div key={label} className="flex min-w-0 gap-3">
                <Icon size={22} className="mt-0.5 shrink-0 text-primary" aria-hidden />
                <div className="min-w-0"><dt className="font-bold text-foreground">{label}</dt><dd className="break-words text-muted-foreground">{href ? <a href={href} target={href.startsWith("https") ? "_blank" : undefined} rel="noopener noreferrer" className="inline-block py-1 underline">{v}</a> : v}</dd></div>
              </div>
            ))}
        </dl>
      </header>

      <section id="agendar" aria-labelledby="agendar-t" className="scroll-mt-40 space-y-5">
        <div>
          <h2 id="agendar-t" className="text-3xl font-black tracking-tight text-foreground">Agende seu horário</h2>
          {notice && <p className="mt-1 font-semibold text-primary">{notice}</p>}
        </div>
        <div className="rounded-3xl border border-border bg-card p-5 shadow-[0_12px_40px_-16px_hsl(158_85%_26%/0.25)] md:p-8">
          <ClinicBooking clinic={clinic} serviceId={serviceId} onService={setServiceId} />
        </div>
      </section>

      {clinic.doctor_name && clinic.doctor_crm && (
        <section aria-labelledby="medico-t" className="grid gap-8 rounded-3xl bg-muted p-5 sm:grid-cols-[14rem_1fr] sm:items-center md:p-8">
          {clinic.doctor_photo && <img src={clinic.doctor_photo} alt={clinic.doctor_name} loading="lazy" className="aspect-square w-56 rounded-2xl object-cover" />}
          <div className="space-y-4">
            <h2 id="medico-t" className="text-3xl font-black tracking-tight text-foreground">{clinic.doctor_name}</h2>
            <p className="font-semibold text-foreground">{clinic.doctor_crm}</p>
            {clinic.doctor_areas && <p className="max-w-prose text-lg text-muted-foreground">Atua em {clinic.doctor_areas}.</p>}
            <p className="max-w-prose text-muted-foreground">Consulta presencial com acompanhamento humanizado{starts ? `, a partir de ${br(starts)}` : ""}. {clinic.consultation_hours}.</p>
            {consult && <Button onClick={() => book(consult.id)} className="h-12 px-7 text-base font-bold">Agendar consulta, {formatBRL(Number(consult.price))}</Button>}
          </div>
        </section>
      )}

      <section aria-labelledby="valores-t" className="space-y-4">
        <h2 id="valores-t" className="text-3xl font-black tracking-tight text-foreground">Presencial na clínica</h2>
        <ul className="divide-y divide-border border-y border-border">
          {clinic.services.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
              <div>
                <p className="font-semibold text-foreground">{s.name}</p>
                {!s.kind && Boolean(s.price) && <p className="text-sm text-muted-foreground">Programa completo</p>}
                {s.from && s.from > today && !isSoon(s, clinic) && <p className="text-sm text-primary">A partir de {br(s.from)}</p>}
              </div>
              <div className="flex shrink-0 items-center gap-4">
                <span className="tabular-nums text-foreground">{isSoon(s, clinic) ? "Em breve" : s.price ? formatBRL(Number(s.price)) : "Sob consulta"}</span>
                {isBookable(s, clinic) && <Button size="sm" variant="outline" onClick={() => book(s.id)} aria-label={`Agendar ${s.name}`}>Agendar</Button>}
                {!isBookable(s, clinic) && !isSoon(s, clinic) && askClinic(s.name) && (
                  <Button size="sm" variant="outline" asChild><a href={askClinic(s.name)!} target="_blank" rel="noopener noreferrer" aria-label={`${s.price ? "Pedir informações" : "Pedir orçamento"}: ${s.name}, pelo WhatsApp da clínica`}>{s.price ? "Pedir informações" : "Pedir orçamento"}</a></Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="online-t" className="space-y-4">
        <div>
          <h2 id="online-t" className="text-3xl font-black tracking-tight text-foreground">Prefere sem sair de casa?</h2>
          <p className="mt-1 text-muted-foreground">Consulte online com os médicos da plataforma, com acompanhamento humanizado.</p>
        </div>
        <ul className="divide-y divide-border border-y border-border">
          {ONLINE.map((o) => (
            <li key={o.sku} className="flex items-center justify-between gap-4 py-3">
              <p className="font-semibold text-foreground">{o.name}</p>
              <div className="flex shrink-0 items-center gap-4">
                <span className="tabular-nums text-foreground">{formatBRL(o.price)}</span>
                <Button size="sm" variant="outline" asChild><Link to={o.to} aria-label={`Pagar ${o.name}`}>Consultar</Link></Button>
              </div>
            </li>
          ))}
        </ul>
        <Link to="/profissionais" className="inline-block font-semibold text-primary hover:underline">Escolher o médico</Link>
      </section>

      {clinic.services.some((s) => s.prep?.length) && (
        <section id="preparo" aria-labelledby="preparo-t" className="max-w-3xl scroll-mt-40 space-y-4">
          <h2 id="preparo-t" className="text-3xl font-black tracking-tight text-foreground">Como se preparar</h2>
          <div className="divide-y divide-border border-y border-border">
            {clinic.services.filter((s) => s.prep?.length && s.kind).map((s) => (
              <details key={s.id} className="py-3">
                <summary className="cursor-pointer py-1 font-semibold text-foreground">{s.name}</summary>
                <ExamPrep service={s} note={clinic.page.prep_note} className="pt-2" />
              </details>
            ))}
          </div>
        </section>
      )}

      <section id="chegar" aria-labelledby="chegar-t" className="scroll-mt-40 space-y-4">
        <h2 id="chegar-t" className="text-3xl font-black tracking-tight text-foreground">Como chegar</h2>
        <ClinicRoutePlanner clinic={clinic} clinics={clinics} />
        {units.length > 1 && (
          <ul className="grid gap-4 sm:grid-cols-2">
            {units.map((u) => (
              <li key={u.name} className="space-y-2 rounded-2xl border border-border p-5">
                <h3 className="text-lg font-bold text-foreground">{u.name}</h3>
                <p className="text-muted-foreground">{u.address}</p>
                {u.note && <p className="text-muted-foreground">{u.note}</p>}
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" asChild><a href={googleMapsLink(u.address)} target="_blank" rel="noopener noreferrer" aria-label={`Rota no Google Maps: ${u.name}`}>Google Maps</a></Button>
                  <Button variant="outline" asChild><a href={wazeLink(u.address)} target="_blank" rel="noopener noreferrer" aria-label={`Rota no Waze: ${u.name}`}>Waze</a></Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {CLINIC_PATH.endsWith(`/${clinic.slug}`) && (
        <section aria-labelledby="faq-t" className="max-w-3xl space-y-6">
          <h2 id="faq-t" className="text-3xl font-black tracking-tight text-foreground">Perguntas frequentes</h2>
          {CLINIC_FAQ.map((x) => <div key={x.q} className="space-y-1"><h3 className="text-lg font-bold text-foreground">{x.q}</h3><p className="text-muted-foreground">{x.a}</p></div>)}
          <ul className="flex flex-wrap gap-x-6 gap-y-2">{TEMA_LINKS.map((t) => <li key={t.path}><Link to={t.path} className="inline-block py-1 font-semibold text-primary hover:underline">{t.name}</Link></li>)}</ul>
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
      <p className="border-t border-border pt-6 text-muted-foreground">Trabalha nesta clínica? <Link to="/clinica/painel" className="font-semibold text-primary hover:underline">Entrar no painel</Link></p>
    </div>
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
