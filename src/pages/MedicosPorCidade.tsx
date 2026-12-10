import { Link, useParams } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowRight, MapPin } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { SEO } from "@/components/SEO";
import { Button } from "@/components/ui/button";
import { CITY_PAGES, cityPageBySlug } from "@/data/cidades";
import { professionals } from "@/data/professionals";
import { publicPracticeAreas } from "@/lib/practice-areas";
import { isPublicProfessionalVisible } from "@/lib/public-professional-visibility";
import { cleanPracticeAreas, extractRqe, formatCrm, isCfmSpecialty } from "@/lib/doctor-seo";
import NotFound from "./NotFound";

// Páginas /medicos-canabidiol e /medicos-canabidiol/<cidade> (03/12/2026, Dr. Edilson).
// Mesmo visual das páginas de conteúdo. Só médicos aprovados e visíveis; preço = o cobrado.
const SITE = "https://plantayraiz.com.br";
const fadeUp = { hidden: { opacity: 0, y: 30 }, visible: { opacity: 1, y: 0, transition: { duration: 0.5 } } };

function cityDoctors(ids: string[]) {
  return ids
    .map((id) => professionals.find((p) => p.id === id))
    .filter((p): p is NonNullable<typeof p> => !!p && isPublicProfessionalVisible({ id: p.id, name: p.name, crm: p.crm }))
    .map((p) => {
      const rqe = extractRqe(p.crm);
      // Sem RQE, especialidade oficial não aparece (regra do CFM).
      const areas = cleanPracticeAreas(publicPracticeAreas(p.tags)).filter((a) => rqe.length || !isCfmSpecialty(a)).slice(0, 3);
      return { id: p.id, name: p.name, registration: formatCrm(p.crm), areas };
    });
}

const MedicosPorCidade = () => {
  const { cidade } = useParams<{ cidade?: string }>();

  if (!cidade) {
    return (
      <div className="min-h-dvh bg-background">
        <Navbar />
        <SEO
          title="Médicos que prescrevem canabidiol por cidade | Planta y Raiz"
          description="Médicos aprovados por cidade de atuação. Atendimento online para todo o Brasil: consulta por vídeo R$ 150, por chat R$ 100."
          url={`${SITE}/medicos-canabidiol`}
        />
        <section className="pt-24 pb-16 md:pt-32">
          <div className="container mx-auto px-4">
            <motion.div className="text-center mb-12" initial="hidden" animate="visible" variants={fadeUp}>
              <h1 className="text-4xl md:text-5xl font-display font-bold text-foreground">Médicos que prescrevem canabidiol por cidade</h1>
            </motion.div>
            <article className="max-w-3xl mx-auto bg-card border border-border rounded-xl p-6 md:p-10">
              <p className="text-muted-foreground leading-relaxed mb-6">
                A cidade é a que cada médico informou no cadastro. O atendimento é online para todo o Brasil, então você pode escolher qualquer médico da lista.
              </p>
              <ul className="space-y-2">
                {CITY_PAGES.map((c) => (
                  <li key={c.slug}>
                    <Link to={`/medicos-canabidiol/${c.slug}`} className="font-semibold text-primary hover:underline">
                      {c.name} ({c.uf})
                    </Link>
                  </li>
                ))}
              </ul>
            </article>
            <div className="mt-12 flex justify-center">
              <Button size="lg" className="font-bold bg-gradient-to-r from-primary to-primary/80 text-primary-foreground" asChild>
                <Link to="/profissionais">Ver a lista completa <ArrowRight size={20} className="ml-2" /></Link>
              </Button>
            </div>
          </div>
        </section>
        <Footer />
      </div>
    );
  }

  const page = cityPageBySlug(cidade);
  const doctors = page ? cityDoctors(page.doctorIds) : [];
  if (!page || !doctors.length) return <NotFound />;

  return (
    <div className="min-h-dvh bg-background">
      <Navbar />
      <SEO
        title={`Médicos que prescrevem canabidiol em ${page.name} | Telemedicina Planta y Raiz`}
        description={`Médicos aprovados em ${page.name} que atendem online na Planta y Raiz. Vídeo R$ 150, chat R$ 100. Atendimento para todo o Brasil.`}
        url={`${SITE}/medicos-canabidiol/${page.slug}`}
      />
      <section className="pt-24 pb-16 md:pt-32">
        <div className="container mx-auto px-4">
          <motion.div className="text-center mb-12" initial="hidden" animate="visible" variants={fadeUp}>
            <h1 className="text-4xl md:text-5xl font-display font-bold text-foreground">Médicos que prescrevem canabidiol em {page.name}</h1>
          </motion.div>

          <article className="max-w-3xl mx-auto bg-card border border-border rounded-xl p-6 md:p-10">
            {page.intro.map((p) => (
              <p key={p} className="text-muted-foreground leading-relaxed mb-4">{p}</p>
            ))}
            <p className="text-muted-foreground leading-relaxed mb-6">
              <strong className="text-foreground font-semibold">Atendimento online para todo o Brasil.</strong> Valores: consulta por vídeo R$ 150, por chat R$ 100.
            </p>

            <h2 className="text-xl font-display font-bold text-foreground mt-2 mb-3">Médicos aprovados em {page.name}</h2>
            <ul className="space-y-4 mb-6">
              {doctors.map((d) => (
                <li key={d.id} className="border border-border rounded-lg p-4">
                  <Link to={`/profissionais/${d.id}`} className="font-semibold text-primary hover:underline">{d.name}</Link>
                  {d.registration && <span className="text-sm text-muted-foreground"> — {d.registration}</span>}
                  {d.areas.length > 0 && <p className="text-sm text-muted-foreground mt-1">Atua em: {d.areas.join(", ")}</p>}
                </li>
              ))}
            </ul>

            {page.slug === "sao-paulo" && (
              <p className="text-muted-foreground leading-relaxed mb-4">
                Prefere atendimento presencial? Conheça a <Link to="/presencial/1cor-umcor-barueri-alphaville" className="font-semibold text-primary hover:underline">Clínica 1Cor (UMCOR), em Barueri e Alphaville</Link>.
              </p>
            )}
            <p className="text-muted-foreground leading-relaxed">
              A indicação de qualquer tratamento, inclusive com canabidiol, depende de avaliação médica individual. O médico pode indicar, não indicar ou sugerir outras opções.
            </p>
          </article>

          <div className="mt-12 flex flex-col sm:flex-row gap-4 justify-center">
            <Button size="lg" className="font-bold bg-gradient-to-r from-primary to-primary/80 text-primary-foreground" asChild>
              <Link to="/profissionais">Ver todos os médicos <ArrowRight size={20} className="ml-2" /></Link>
            </Button>
            <Button size="lg" variant="outline" className="font-bold" asChild>
              <Link to="/medicos-canabidiol"><MapPin size={18} className="mr-2" /> Outras cidades</Link>
            </Button>
          </div>
        </div>
      </section>
      <Footer />
    </div>
  );
};

export default MedicosPorCidade;
