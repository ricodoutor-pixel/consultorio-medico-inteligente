import { Fragment, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { ArrowRight } from "lucide-react";
import { motion } from "framer-motion";
import { contentPageByPath, type ContentBlock } from "@/lib/content-pages";
import NotFound from "./NotFound";

const fadeUp = { hidden: { opacity: 0, y: 30 }, visible: { opacity: 1, y: 0, transition: { duration: 0.5 } } };

/** "**negrito**" vira <strong>. */
function rich(text: string): ReactNode {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") ? (
      <strong key={i} className="text-foreground font-semibold">{part.slice(2, -2)}</strong>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  );
}

function Block({ block }: { block: ContentBlock }) {
  if (block.kind === "h2") return <h2 className="text-xl font-display font-bold text-foreground mt-8 mb-3">{block.text}</h2>;
  if (block.kind === "p") return <p className="text-muted-foreground leading-relaxed mb-4">{rich(block.text)}</p>;
  const List = block.kind === "ol" ? "ol" : "ul";
  return (
    <List className={`${block.kind === "ol" ? "list-decimal" : "list-disc"} pl-6 space-y-2 text-muted-foreground leading-relaxed mb-4`}>
      {block.items.map((item) => (
        <li key={item}>{rich(item)}</li>
      ))}
    </List>
  );
}

// Mesmo visual da página /perguntas-frequentes; texto em src/lib/content-pages.ts.
const ConteudoPagina = () => {
  const { pathname } = useLocation();
  const page = contentPageByPath(pathname.replace(/\/+$/, "") || "/");
  if (!page) return <NotFound />;

  return (
    <div className="min-h-dvh bg-background">
      <Navbar />

      <section className="pt-24 pb-16 md:pt-32">
        <div className="container mx-auto px-4">
          <motion.div className="text-center mb-12" initial="hidden" animate="visible" variants={fadeUp}>
            <h1 className="text-4xl md:text-5xl font-display font-bold text-foreground">{page.h1}</h1>
          </motion.div>

          <article className="max-w-3xl mx-auto bg-card border border-border rounded-xl p-6 md:p-10">
            {page.blocks.map((block, i) => (
              <Block key={i} block={block} />
            ))}
          </article>

          <div className="mt-12 flex flex-col sm:flex-row gap-4 justify-center">
            {page.actions.map((a, i) => (
              <Button
                key={a.to}
                size="lg"
                variant={i === 0 ? "default" : "outline"}
                className={i === 0 ? "font-bold bg-gradient-to-r from-primary to-primary/80 text-primary-foreground" : "font-bold"}
                asChild
              >
                <Link to={a.to}>
                  {a.label} {i === 0 && <ArrowRight size={20} className="ml-2" />}
                </Link>
              </Button>
            ))}
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
};

export default ConteudoPagina;
