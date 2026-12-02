import { useEffect } from "react";
import { Link } from "react-router-dom";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { ArrowRight } from "lucide-react";
import { motion } from "framer-motion";
import { FAQ_GROUPS, faqPageJsonLd } from "@/lib/faq-content";

const fadeUp = { hidden: { opacity: 0, y: 30 }, visible: { opacity: 1, y: 0, transition: { duration: 0.5 } } };

// Mesmo visual da página /faq; conteúdo em src/lib/faq-content.ts.
const PerguntasFrequentes = () => {
  useEffect(() => {
    const id = "faq-page-jsonld";
    let script = document.getElementById(id) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement("script");
      script.id = id;
      script.type = "application/ld+json";
      document.head.appendChild(script);
    }
    script.textContent = JSON.stringify(faqPageJsonLd());
    return () => document.getElementById(id)?.remove();
  }, []);

  return (
    <div className="min-h-dvh bg-background">
      <Navbar />

      <section className="pt-24 pb-16 md:pt-32">
        <div className="container mx-auto px-4">
          <motion.div className="text-center mb-16" initial="hidden" animate="visible" variants={fadeUp}>
            <h1 className="text-4xl md:text-6xl font-display font-bold text-foreground mb-4">
              Perguntas <span className="text-gradient-gold">Frequentes</span>
            </h1>
            <p className="text-xl text-muted-foreground max-w-2xl mx-auto">
              Preços, como funciona, receita, Anvisa e cadastro de médicos
            </p>
          </motion.div>

          <div className="max-w-4xl mx-auto space-y-8">
            {FAQ_GROUPS.map((group, gi) => (
              <div key={group.category}>
                <h2 className="text-xl font-display font-bold text-foreground mb-4">{group.category}</h2>
                <Accordion type="single" collapsible className="space-y-3">
                  {group.questions.map((item, qi) => (
                    <AccordionItem key={item.q} value={`${gi}-${qi}`} className="bg-card border border-border rounded-xl px-6">
                      <AccordionTrigger className="text-left hover:no-underline py-4">
                        <h3 className="font-bold text-foreground text-sm">{item.q}</h3>
                      </AccordionTrigger>
                      <AccordionContent className="text-muted-foreground pb-4 text-sm leading-relaxed">{item.a}</AccordionContent>
                    </AccordionItem>
                  ))}
                </Accordion>
              </div>
            ))}
          </div>

          <div className="mt-16 text-center">
            <p className="text-muted-foreground mb-6">Quer começar?</p>
            <Button size="lg" className="font-bold bg-gradient-to-r from-primary to-primary/80 text-primary-foreground" asChild>
              <Link to="/orientacao-tecnica">
                Orientação Técnica <ArrowRight size={20} className="ml-2" />
              </Link>
            </Button>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
};

export default PerguntasFrequentes;
