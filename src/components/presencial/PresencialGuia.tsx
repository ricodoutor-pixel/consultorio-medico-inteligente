import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { CLINIC_PATH, GUIA as g, TEMA_LINKS } from "@/data/presencial-guia";

/** Conteúdo abaixo do mapa: o que a clínica faz e como é a recuperação do coração. */
export function PresencialGuia() {
  return (
    <div className="container mx-auto max-w-5xl space-y-10 px-4 py-8 pb-24 md:space-y-20 md:py-16 md:pb-28">
      <header className="max-w-3xl space-y-3 md:space-y-5">
        <h1 className="text-balance text-[1.6rem] font-black leading-tight tracking-tight text-foreground md:text-5xl">{g.h1}</h1>
        <p className="text-base text-muted-foreground md:text-lg">{g.intro}</p>
        <p className="font-semibold text-foreground md:text-lg">{g.cta}</p>
        <Button asChild className="h-12 w-full px-7 text-base font-bold sm:w-auto"><Link to={CLINIC_PATH}>Agende agora</Link></Button>
      </header>

      <div className="grid gap-10 md:grid-cols-2 md:gap-12">
        <section className="space-y-4">
          <h2 className="text-xl font-black leading-tight tracking-tight md:text-2xl text-foreground">{g.servicosTitulo}</h2>
          <ul className="divide-y divide-border border-y border-border">{g.servicos.map((x) => <li key={x} className="py-2 text-foreground md:py-3">{x}</li>)}</ul>
          <ul className="space-y-1">{TEMA_LINKS.map((t) => <li key={t.path}><Link to={t.path} className="inline-block py-1 font-semibold text-primary hover:underline">{t.name}</Link></li>)}</ul>
        </section>
        <section className="space-y-4">
          <h2 className="text-xl font-black leading-tight tracking-tight md:text-2xl text-foreground">{g.bairrosTitulo}</h2>
          <p className="text-base text-muted-foreground md:text-lg">{g.bairros.join(", ")}.</p>
        </section>
      </div>

      <section className="max-w-3xl space-y-4 md:space-y-6">
        <h2 className="text-xl font-black leading-tight tracking-tight md:text-2xl text-foreground">{g.faqTitulo}</h2>
        {g.faq.map((x) => <div key={x.q} className="space-y-1"><h3 className="text-base font-bold leading-snug md:text-lg text-foreground">{x.q}</h3><p className="text-muted-foreground">{x.a}</p></div>)}
      </section>
      <section id="vida-apos-cirurgia" className="scroll-mt-40 space-y-6 border-t border-border pt-8 md:space-y-8 md:pt-16">
        <div className="max-w-3xl space-y-3"><h2 className="text-xl font-black leading-tight tracking-tight md:text-2xl text-foreground">{g.coracaoSecao}</h2><p className="text-base text-muted-foreground md:text-lg">{g.coracaoTitulo}</p></div>
        <div className="grid gap-x-12 gap-y-5 md:grid-cols-2 md:gap-y-8">
          {g.coracao.map((x) => (
            <div key={x.t} className="space-y-1 md:space-y-2"><h3 className="text-base font-bold md:text-xl text-foreground">{x.t}</h3><p className="text-muted-foreground">{x.p}</p></div>
          ))}
        </div>
        <p className="rounded-2xl bg-muted p-4 font-semibold md:p-5 text-foreground">{g.alerta}</p>
        <p className="text-sm text-muted-foreground">{g.aviso}</p>
      </section>
    </div>
  );
}
