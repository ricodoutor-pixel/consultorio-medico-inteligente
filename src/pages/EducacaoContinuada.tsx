import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { Gift, ExternalLink } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  fetchEducationPartners,
  priceLabel,
  trackEducationClick,
  type EducationPartner,
} from "@/lib/education-partners";

export default function EducacaoContinuada() {
  const [partners, setPartners] = useState<EducationPartner[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetchEducationPartners().then((rows) => {
      if (!active) return;
      setPartners(rows);
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  return (
    <div className="min-h-dvh bg-background">
      {partners.length === 0 && (
        // Sem curso publicado a página fica fora do Google; entra quando o primeiro parceiro for ligado.
        <Helmet>
          <meta name="robots" content="noindex, follow" />
        </Helmet>
      )}
      <Navbar />
      <main className="container mx-auto max-w-5xl px-4 pt-28 pb-16">
        <header className="mb-8 max-w-3xl">
          <h1 className="text-3xl font-black md:text-4xl">Educação continuada em medicina canabinoide</h1>
          <p className="mt-3 text-muted-foreground">
            Cursos de instituições parceiras para médicos que querem se aprofundar em medicina canabinoide.
            A Planta y Raiz não é a instituição de ensino e não emite certificado: inscrição, conteúdo e
            certificação são de responsabilidade de cada instituição.
          </p>
        </header>

        <Card className="mb-10 border-primary/30 bg-primary/5">
          <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <Gift className="h-6 w-6 shrink-0 text-primary" aria-hidden="true" />
              <p className="font-bold">Presente: ebook gratuito de medicina canabinoide</p>
            </div>
            <Button asChild>
              <Link to="/ebook">Baixar o ebook</Link>
            </Button>
          </CardContent>
        </Card>

        <h2 className="mb-4 text-xl font-bold">Cursos de parceiros</h2>

        {loading ? (
          <p className="text-muted-foreground">Carregando cursos...</p>
        ) : partners.length === 0 ? (
          <Card>
            <CardContent className="p-6 text-sm text-muted-foreground">
              Ainda não há cursos de parceiros publicados. Volte em breve.
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {partners.map((partner) => {
              const price = priceLabel(partner.is_free);
              return (
                <Card key={partner.code} className="flex flex-col">
                  <CardContent className="flex flex-1 flex-col gap-3 p-5">
                    {partner.logo_url ? (
                      <img
                        src={partner.logo_url}
                        alt={`Logo ${partner.name}`}
                        loading="lazy"
                        width={160}
                        height={48}
                        className="h-12 w-auto max-w-[160px] object-contain object-left"
                      />
                    ) : null}
                    <div>
                      <p className="text-sm text-muted-foreground">{partner.name}</p>
                      <h3 className="text-lg font-bold leading-snug">{partner.course_name || "Curso"}</h3>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {partner.course_workload ? <Badge variant="outline">{partner.course_workload}</Badge> : null}
                      {price ? <Badge variant={partner.is_free ? "default" : "secondary"}>{price}</Badge> : null}
                    </div>
                    <Button asChild className="mt-auto">
                      <a
                        href={partner.course_url!}
                        target="_blank"
                        rel="noopener noreferrer sponsored"
                        onClick={() => trackEducationClick(partner.code)}
                      >
                        Conhecer o curso
                        <ExternalLink className="ml-2 h-4 w-4" aria-hidden="true" />
                      </a>
                    </Button>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}

        <p className="mt-8 text-xs text-muted-foreground">
          Os botões levam ao site de cada instituição. O link pode identificar que você chegou pela Planta y Raiz.
        </p>
      </main>
      <Footer />
    </div>
  );
}
