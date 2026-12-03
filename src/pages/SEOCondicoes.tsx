import { useParams, Link } from "react-router-dom";
import { CONDITIONS } from "@/data/condicoes";
import { doctorsForCondition } from "@/lib/condition-doctors";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { SEO } from "@/components/SEO";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ArrowRight, BookOpen, Stethoscope, Leaf, Shield, CheckCircle2 } from "lucide-react";
import { motion } from "framer-motion";

const fadeUp = { hidden: { opacity: 0, y: 20 }, visible: { opacity: 1, y: 0, transition: { duration: 0.4 } } };

// Textos revisados em 03/12/2026 (CFM/Anvisa); versão anterior em docs/historico/SEOCondicoes_textos_ate_2026-12-03.tsx.txt
const conditions = CONDITIONS;
// Condições que mostram o bloco de médicos (doenças; as páginas de normas não).
const CONDITION_DOCTOR_SLUGS: Record<string, true> = Object.fromEntries(
  Object.keys(CONDITIONS).filter((k) => !CONDITIONS[k].references).map((k) => [k, true]),
);

const SEOCondicoes = () => {
  const { condicao } = useParams<{ condicao: string }>();
  const data = condicao ? conditions[condicao] : null;
  const conditionDoctors = condicao ? doctorsForCondition(condicao) : [];
  const rawLabel = data ? data.h1.split(" e cannabis")[0].split(":")[0] : "";
  // Mantém nomes próprios e siglas (Parkinson, Alzheimer, TDAH, TEA); o resto começa em minúscula.
  const conditionLabel = /^(Parkinson|Alzheimer|TDAH)/.test(rawLabel) ? rawLabel : rawLabel.charAt(0).toLowerCase() + rawLabel.slice(1);

  if (!data) {
    // Index page - list all conditions
    return (
      <div className="min-h-dvh bg-background">
        <Navbar />
        <SEO title="Tratamentos com Cannabis Medicinal | Planta & Raiz" description="Informações sobre cannabis medicinal em diversas condições e como agendar avaliação médica online. Consulta por vídeo R$ 150, por chat R$ 100." />
        
        <section className="pt-24 pb-16 md:pt-32">
          <div className="container mx-auto px-4 max-w-5xl">
            <motion.div className="text-center mb-12" initial="hidden" animate="visible" variants={fadeUp}>
              <h1 className="text-3xl md:text-5xl font-display font-black text-foreground mb-4">
                Tratamentos com <span className="text-gradient-green">Cannabis Medicinal</span>
              </h1>
              <p className="text-muted-foreground text-lg max-w-2xl mx-auto">
                Informações educativas sobre cada condição e como agendar uma avaliação médica online.
              </p>
            </motion.div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {Object.entries(conditions).map(([slug, c]) => (
                <Link key={slug} to={`/tratamentos/${slug}`}>
                  <Card className="border-border hover:border-primary/30 transition-colors h-full">
                    <CardContent className="p-5">
                      <div className="w-10 h-10 rounded-2xl bg-primary/10 flex items-center justify-center mb-3">
                        <Leaf size={20} className="text-primary" />
                      </div>
                      <h2 className="font-display font-black text-foreground mb-2 text-sm">{c.h1.replace("Tratamento de ", "").replace(" com Cannabis Medicinal", "")}</h2>
                      <p className="text-xs text-muted-foreground line-clamp-2">{c.content[0]}</p>
                      <p className="text-xs text-primary font-bold mt-2 flex items-center gap-1">
                        Saiba mais <ArrowRight size={12} />
                      </p>
                    </CardContent>
                  </Card>
                </Link>
              ))}
            </div>
          </div>
        </section>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-background">
      <Navbar />
      <SEO title={data.title} description={data.description} />

      <article className="pt-24 pb-16 md:pt-32">
        <div className="container mx-auto px-4 max-w-4xl">
          <motion.div initial="hidden" animate="visible" variants={fadeUp}>
            <Link to="/tratamentos" className="text-sm text-muted-foreground hover:text-foreground mb-6 inline-block">
              ← Todos os tratamentos
            </Link>

            <div className="flex items-center gap-3 mb-2">
              <span className="text-xs px-3 py-1 rounded-full bg-primary/10 text-primary font-bold">CID: {data.cid}</span>
              <span className="text-xs px-3 py-1 rounded-full bg-secondary/10 text-secondary font-bold">Informação educativa</span>
            </div>

            <h1 className="text-3xl md:text-4xl font-display font-black text-foreground mb-6">{data.h1}</h1>

            {/* Content */}
            <div className="space-y-4 mb-10">
              {data.content.map((p, i) => (
                <p key={i} className="text-muted-foreground leading-relaxed">{p}</p>
              ))}
            </div>

            {/* Documentos e normas (só nas páginas de normas) */}
            {(data.documents?.length || data.references?.length) ? (
              <Card className="border-border mb-8">
                <CardContent className="p-6">
                  {data.documents?.length ? (
                    <>
                      <h2 className="font-display font-black text-foreground mb-4 flex items-center gap-2">
                        <CheckCircle2 size={18} className="text-primary" /> Documentos
                      </h2>
                      <div className="grid sm:grid-cols-2 gap-3 mb-6">
                        {data.documents.map((d) => (
                          <div key={d} className="flex items-center gap-2 p-3 rounded-xl bg-muted/30 border border-border">
                            <CheckCircle2 size={14} className="text-primary shrink-0" />
                            <span className="text-sm text-foreground font-medium">{d}</span>
                          </div>
                        ))}
                      </div>
                    </>
                  ) : null}
                  {data.references?.length ? (
                    <>
                      <h2 className="font-display font-black text-foreground mb-4 flex items-center gap-2">
                        <BookOpen size={18} className="text-primary" /> Normas citadas
                      </h2>
                      <ol className="space-y-3">
                        {data.references.map((r, i) => (
                          <li key={r} className="flex items-start gap-3">
                            <span className="w-6 h-6 rounded-lg bg-primary/10 text-primary text-xs font-black flex items-center justify-center shrink-0">{i + 1}</span>
                            <span className="text-sm text-muted-foreground">{r}</span>
                          </li>
                        ))}
                      </ol>
                    </>
                  ) : null}
                </CardContent>
              </Card>
            ) : null}

            {/* Médicos aprovados com essa área no cadastro (03/12/2026) */}
            {condicao && condicao in CONDITION_DOCTOR_SLUGS ? (
              <Card className="border-border mb-8">
                <CardContent className="p-6">
                  {conditionDoctors.length ? (
                    <>
                      <h2 className="font-display font-black text-foreground mb-4 flex items-center gap-2">
                        <Stethoscope size={18} className="text-primary" /> Médicos aprovados que atendem casos de {conditionLabel}
                      </h2>
                      <ul className="space-y-2 mb-4">
                        {conditionDoctors.map((d) => (
                          <li key={d.id}>
                            <Link to={`/profissionais/${d.id}`} className="text-sm font-semibold text-primary hover:underline">
                              {d.name}{d.registration ? ` — ${d.registration}` : ""}
                            </Link>
                          </li>
                        ))}
                      </ul>
                      <p className="text-sm text-muted-foreground">
                        Consulta online por vídeo (R$ 150) ou chat (R$ 100). A indicação de tratamento depende de avaliação médica individual.
                      </p>
                    </>
                  ) : (
                    <>
                      <h2 className="font-display font-black text-foreground mb-4 flex items-center gap-2">
                        <Stethoscope size={18} className="text-primary" /> Quem pode avaliar seu caso
                      </h2>
                      <p className="text-sm text-muted-foreground">
                        Todos os médicos da nossa lista atendem online e podem avaliar seu caso e indicar o caminho adequado.{" "}
                        <Link to="/profissionais" className="font-semibold text-primary hover:underline">Ver a lista de médicos</Link>
                      </p>
                    </>
                  )}
                </CardContent>
              </Card>
            ) : null}

            {/* CTA */}
            <Card className="border-primary/20 bg-primary/5">
              <CardContent className="p-6 md:p-8 text-center">
                <Shield size={32} className="text-primary mx-auto mb-3" />
                <h2 className="text-xl md:text-2xl font-display font-black text-foreground mb-2">Inicie Seu Cuidado Médico Agora</h2>
                <p className="text-sm text-muted-foreground mb-6 max-w-lg mx-auto">
                  Agende sua orientação com médicos prescritores habilitados pelo CFM ou inicie sua triagem clínica gratuita agora mesmo no WhatsApp com a nossa assistente inteligente.
                </p>
                <div className="flex flex-col sm:flex-row gap-3 justify-center items-center">
                  <Button className="font-black bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl h-12 px-6 shadow-md transition-all hover:scale-105" asChild>
                    <a href="https://wa.me/5511991363154?text=Ol%C3%A1%2C%20Enfermeira%20Brisa!%20Vi%20a%20p%C3%A1gina%20de%20tratamentos%20e%20gostaria%20de%20fazer%20minha%20triagem." target="_blank" rel="noopener noreferrer">
                      <Stethoscope size={16} className="mr-2" /> Fale com a Enfª Brisa e faça sua triagem agora
                    </a>
                  </Button>
                  <Button variant="outline" className="font-black rounded-2xl h-12 px-6 border-primary/30 text-primary hover:bg-primary/10" asChild>
                    <Link to="/profissionais">Ver Médicos Prescritores</Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        </div>
      </article>

      <Footer />
    </div>
  );
};

export default SEOCondicoes;
