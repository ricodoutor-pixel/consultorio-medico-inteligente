import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { CLINIC_PATH, GUIA as g, TEMA_LINKS } from "@/data/presencial-guia";

/** Conteúdo abaixo do mapa: o que a clínica faz e como é a recuperação do coração. */
export function PresencialGuia() {
  return (
    <div className="container mx-auto max-w-5xl space-y-20 px-4 py-16 pb-28">
      <header className="max-w-3xl space-y-5">
        <h1 className="text-balance text-4xl font-black tracking-tight text-foreground md:text-5xl">{g.h1}</h1>
        <p className="text-lg text-muted-foreground">{g.intro}</p>
        <p className="text-lg font-semibold text-foreground">{g.cta}</p>
        <Button asChild className="h-12 px-7 text-base font-bold"><Link to={CLINIC_PATH}>Agende agora</Link></Button>
      </header>

      <div className="grid gap-12 md:grid-cols-2">
        <section className="space-y-4">
          <h2 className="text-2xl font-black tracking-tight text-foreground">{g.servicosTitulo}</h2>
          <ul className="divide-y divide-border border-y border-border">{g.servicos.map((x) => <li key={x} className="py-3 text-foreground">{x}</li>)}</ul>
          <ul className="space-y-1">{TEMA_LINKS.map((t) => <li key={t.path}><Link to={t.path} className="inline-block py-1 font-semibold text-primary hover:underline">{t.name}</Link></li>)}</ul>
        </section>
        <section className="space-y-4">
          <h2 className="text-2xl font-black tracking-tight text-foreground">{g.bairrosTitulo}</h2>
          <p className="text-lg text-muted-foreground">{g.bairros.join(", ")}.</p>
        </section>
      </div>

      <section className="max-w-3xl space-y-6">
        <h2 className="text-2xl font-black tracking-tight text-foreground">{g.faqTitulo}</h2>
        {g.faq.map((x) => <div key={x.q} className="space-y-1"><h3 className="text-lg font-bold text-foreground">{x.q}</h3><p className="text-muted-foreground">{x.a}</p></div>)}
      </section>
      <section id="vida-apos-cirurgia" className="scroll-mt-40 space-y-8 border-t border-border pt-16">
        <div className="max-w-3xl space-y-3"><h2 className="text-2xl font-black tracking-tight text-foreground">{g.coracaoSecao}</h2><p className="text-lg text-muted-foreground">{g.coracaoTitulo}</p></div>
        <div className="grid gap-x-12 gap-y-8 md:grid-cols-2">
          {g.coracao.map((x) => (
            <div key={x.t} className="space-y-2"><h3 className="text-xl font-bold text-foreground">{x.t}</h3><p className="text-muted-foreground">{x.p}</p></div>
          ))}
        </div>
        <p className="rounded-2xl bg-muted p-5 font-semibold text-foreground">{g.alerta}</p>
        <p className="text-sm text-muted-foreground">{g.aviso}</p>
      </section>
    </div>
  );
}
