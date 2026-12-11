import { Link, useParams } from "react-router-dom";
import { Footer } from "@/components/Footer";
import { Navbar } from "@/components/Navbar";
import { Button } from "@/components/ui/button";
import { clinicWhatsapp, FALLBACK_CLINICS } from "@/data/partner-clinics";
import { CLINIC_PATH } from "@/data/presencial-guia";
import { TEMAS, temaLinks } from "@/data/presencial-temas";
import { useLightPage } from "@/hooks/useLightPage";
import NotFound from "@/pages/NotFound";

/** Páginas de conteúdo da unidade de Barueri (canabidiol, exames e reabilitação). */
export default function PresencialTema() {
  useLightPage();
  const { tema } = useParams();
  const t = TEMAS.find((x) => x.path === `/presencial/barueri/${tema}`);
  if (!t) return <NotFound />;

  const cta = t.cta.to === "whatsapp"
    ? <a href={clinicWhatsapp(FALLBACK_CLINICS[0], `Olá, vim pelo site da Planta y Raiz e quero saber sobre: ${t.short}.`)!} target="_blank" rel="noopener noreferrer">{t.cta.label}</a>
    : <Link to={t.cta.to}>{t.cta.label}</Link>;

  return (
    <div className="min-h-dvh bg-background">
      <Navbar />
      <main className="pt-16 md:pt-[72px]">
        <article className="container mx-auto max-w-3xl space-y-8 px-4 py-5 pb-24 md:space-y-12 md:py-10 md:pb-28">
          <header className="space-y-3 md:space-y-5">
            <nav aria-label="Você está em" className="text-sm text-muted-foreground">
              <Link to="/presencial" className="inline-block py-1 hover:underline">Presencial</Link> › <Link to={CLINIC_PATH} className="inline-block py-1 hover:underline">1Cor Barueri</Link>
            </nav>
            <h1 className="text-balance text-[1.6rem] font-black leading-tight tracking-tight text-foreground md:text-5xl">{t.h1}</h1>
            {t.intro.map((x) => <p key={x} className="text-base text-muted-foreground md:text-lg">{x}</p>)}
            <Button asChild className="h-12 w-full px-7 text-base font-bold sm:w-auto">{cta}</Button>
          </header>
          {t.blocks.map((b) => (
            <section key={b.h} className="space-y-2 md:space-y-3">
              <h2 className="text-xl font-black leading-tight tracking-tight text-foreground md:text-2xl">{b.h}</h2>
              {b.p?.map((x) => <p key={x} className="text-base text-muted-foreground md:text-lg">{x}</p>)}
              {b.list && <ul className="list-disc space-y-1.5 pl-5 text-base text-muted-foreground md:text-lg">{b.list.map((x) => <li key={x} className="text-base md:text-lg">{x}</li>)}</ul>}
              {b.note && <p className="text-sm text-muted-foreground">{b.note}</p>}
            </section>
          ))}
          <section className="space-y-4 md:space-y-5">
            <h2 className="text-xl font-black leading-tight tracking-tight text-foreground md:text-2xl">Perguntas frequentes</h2>
            {t.faq.map((x) => <div key={x.q} className="space-y-1"><h3 className="text-base font-bold leading-snug md:text-lg text-foreground">{x.q}</h3><p className="text-base text-muted-foreground md:text-lg">{x.a}</p></div>)}
          </section>
          <Button asChild className="h-12 w-full px-7 text-base font-bold sm:w-auto">{cta}</Button>
          <section className="space-y-3 border-t border-border pt-6 md:pt-8">
            <h2 className="text-lg font-bold text-foreground md:text-xl">Veja também</h2>
            <ul className="grid gap-1 sm:grid-cols-2">{temaLinks(t).map((x) => <li key={x.path}><Link to={x.path} className="inline-block py-2 font-semibold text-primary hover:underline">{x.name}</Link></li>)}</ul>
          </section>
          <p className="text-sm text-muted-foreground">Conteúdo educativo. Não substitui a consulta médica.</p>
        </article>
      </main>
      <Footer />
    </div>
  );
}
