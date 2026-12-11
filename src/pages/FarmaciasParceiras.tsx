import { Link } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  MapPin,
  MessageCircle,
  BookOpen,
  ShieldCheck,
  CheckCircle2,
  ArrowRight,
  Clock,
  FileCheck2,
  Building2,
} from "lucide-react";

const BENEFITS = [
  {
    icon: MapPin,
    title: "Apareça para pacientes com receita na sua região",
    desc: "Pacientes que já concluíram a consulta médica buscam farmácias homologadas próximas da sua cidade e estado.",
  },
  {
    icon: Building2,
    title: "Presença no mapa e vitrine institucional",
    desc: "Sua farmácia ganha ficha pública com endereço, cidade/UF, logomarca e foto da fachada após a aprovação regulatória.",
  },
  {
    icon: MessageCircle,
    title: "Contato direto com o paciente",
    desc: "Atendimento rápido por WhatsApp para conferir a receita médica, informar disponibilidade e combinar retirada ou entrega.",
  },
  {
    icon: BookOpen,
    title: "Catálogo técnico para profissionais prescritores",
    desc: "Médicos e profissionais cadastrados consultam a rede de farmácias homologadas e o portfólio técnico de cada parceira.",
  },
] as const;

export default function FarmaciasParceiras() {
  return (
    <div className="min-h-dvh bg-background flex flex-col">
      <Helmet>
        <title>Farmácias Parceiras — Cadastro Gratuito | Planta y Raiz</title>
        <meta
          name="description"
          content="Cadastre sua farmácia gratuitamente na Planta y Raiz. Apareça para pacientes com receita na sua região, no mapa e no catálogo para profissionais, dentro das normas ANVISA."
        />
        <link rel="canonical" href="https://plantayraiz.com.br/farmacias-parceiras" />
      </Helmet>

      <Navbar />

      <main className="flex-1 container mx-auto max-w-5xl px-4 pt-20 pb-20 space-y-8 md:pt-24 md:space-y-12">
        {/* Hero */}
        <section className="text-center space-y-4 max-w-3xl mx-auto">
          <Badge variant="outline" className="bg-emerald-500/10 text-emerald-500 border-emerald-500/30 font-semibold">
            Rede de Farmácias Parceiras · Cadastro em 1 minuto
          </Badge>
          <h1 className="text-[1.6rem] leading-tight sm:text-4xl md:text-5xl font-display font-black text-foreground tracking-tight">
            Conecte sua farmácia a pacientes com receita médica
          </h1>
          <p className="text-base md:text-lg text-muted-foreground leading-relaxed">
            Cadastro gratuito em 2 etapas: entre agora em 1 minuto só com os dados básicos da farmácia e envie CRF, AFE/Alvará e documentos depois, no seu painel.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <Button asChild size="lg" className="h-12 px-7 font-black rounded-xl gap-2 w-full sm:w-auto">
              <Link to="/cadastro-farmacia">
                Cadastrar minha farmácia <ArrowRight size={18} />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="h-12 px-6 font-bold rounded-xl w-full sm:w-auto">
              <Link to="/login?redirect=%2Flojistas">Já tenho cadastro</Link>
            </Button>
          </div>
        </section>

        {/* O que a farmácia ganha */}
        <section className="space-y-4">
          <h2 className="text-xl md:text-2xl font-display font-black text-foreground">
            O que a sua farmácia ganha
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {BENEFITS.map((b) => (
              <Card key={b.title} className="border-border/60">
                <CardContent className="p-4 md:p-5 flex items-start gap-3 md:gap-4">
                  <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                    <b.icon size={20} />
                  </div>
                  <div className="space-y-1">
                    <h3 className="font-bold text-foreground text-base">{b.title}</h3>
                    <p className="text-sm text-muted-foreground leading-relaxed">{b.desc}</p>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        {/* Quanto custa */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Card className="border-emerald-500/30 bg-emerald-500/5">
            <CardContent className="p-4 md:p-6 space-y-3">
              <Badge className="bg-emerald-500 text-black font-bold">Cadastro Gratuito</Badge>
              <h2 className="text-xl font-display font-black text-foreground">Quanto custa entrar</h2>
              <ul className="space-y-2.5 text-sm text-muted-foreground">
                <li className="flex items-start gap-2">
                  <CheckCircle2 size={16} className="text-emerald-500 shrink-0 mt-0.5" />
                  <span><strong className="text-foreground">Cadastro 100% gratuito</strong> — sem taxa de adesão e sem mensalidade obrigatória.</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 size={16} className="text-emerald-500 shrink-0 mt-0.5" />
                  <span><strong className="text-foreground">Taxa de 5% apenas sobre vendas concluídas na plataforma</strong> (95% ficam com a farmácia).</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 size={16} className="text-emerald-500 shrink-0 mt-0.5" />
                  <span><strong className="text-foreground">Plano Lojista opcional (R$ 99/mês):</strong> recursos extras de painel e destaque; não é obrigatório e não substitui a aprovação documental.</span>
                </li>
              </ul>
            </CardContent>
          </Card>

          <Card className="border-border/60">
            <CardContent className="p-4 md:p-6 space-y-3">
              <Badge variant="outline" className="border-primary/40 text-primary font-bold">
                Conformidade ANVISA
              </Badge>
              <h2 className="text-xl font-display font-black text-foreground flex items-center gap-2">
                <ShieldCheck size={20} className="text-primary" /> Regras da Anvisa
              </h2>
              <ul className="space-y-2.5 text-sm text-muted-foreground">
                <li className="flex items-start gap-2">
                  <FileCheck2 size={16} className="text-primary shrink-0 mt-0.5" />
                  <span><strong className="text-foreground">RDC 327/2019 e RDC 660/2022:</strong> toda farmácia parceira opera em conformidade com a legislação sanitária vigente.</span>
                </li>
                <li className="flex items-start gap-2">
                  <FileCheck2 size={16} className="text-primary shrink-0 mt-0.5" />
                  <span><strong className="text-foreground">Zero publicidade ao público geral:</strong> é proibida qualquer propaganda, promoção ou promessa terapêutica de produtos à base de cannabis.</span>
                </li>
                <li className="flex items-start gap-2">
                  <FileCheck2 size={16} className="text-primary shrink-0 mt-0.5" />
                  <span><strong className="text-foreground">Venda somente com receita médica válida:</strong> conferida pelo farmacêutico responsável técnico (CRF ativo), com sigilo LGPD.</span>
                </li>
              </ul>
            </CardContent>
          </Card>
        </section>

        {/* Como funciona em 2 etapas */}
        <section className="rounded-2xl border border-border/60 bg-muted/20 p-6 md:p-8 space-y-5">
          <div className="space-y-1">
            <h2 className="text-xl md:text-2xl font-display font-black text-foreground">
              Como funciona o cadastro em 2 etapas
            </h2>
            <p className="text-sm text-muted-foreground">
              Sem burocracia no primeiro clique e com rigor regulatório antes da publicação.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-xl border border-border bg-card p-4 space-y-1.5">
              <span className="text-xs font-bold text-emerald-500 flex items-center gap-1.5">
                <Clock size={14} /> Etapa 1 · 1 minuto
              </span>
              <h3 className="font-bold text-foreground">Crie seu acesso</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Informe nome da farmácia, CNPJ, cidade/UF, responsável, WhatsApp, e-mail e senha. Sem CPF e sem anexar documentos agora.
              </p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4 space-y-1.5">
              <span className="text-xs font-bold text-primary flex items-center gap-1.5">
                <FileCheck2 size={14} /> Etapa 2 · No painel
              </span>
              <h3 className="font-bold text-foreground">Envie a documentação</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                No seu tempo, informe farmacêutico responsável + CRF e envie AFE/Alvará sanitário, foto da fachada, logomarca e contrato social.
              </p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4 space-y-1.5">
              <span className="text-xs font-bold text-amber-500 flex items-center gap-1.5">
                <ShieldCheck size={14} /> Homologação
              </span>
              <h3 className="font-bold text-foreground">Aprovação e vitrine</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Nossa equipe confere os documentos e aprova sua farmácia. Só após essa aprovação ela aparece na vitrine pública.
              </p>
            </div>
          </div>

          <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-border/60">
            <p className="text-xs text-muted-foreground">
              A Planta y Raiz é uma plataforma tecnológica e não vende nem armazena medicamentos.
            </p>
            <Button asChild size="lg" className="h-12 px-7 font-black rounded-xl gap-2 w-full sm:w-auto">
              <Link to="/cadastro-farmacia">
                Cadastrar minha farmácia <ArrowRight size={18} />
              </Link>
            </Button>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
