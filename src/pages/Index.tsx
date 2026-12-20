import BrisaPhoto from "@/assets/brisa-enfermeira.webp";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Leaf, Users, Star, ArrowRight, TrendingUp, UserPlus, Download, Quote, Network } from "lucide-react";
import { motion } from "framer-motion";
import { lazy, Suspense } from "react";
const CannabisMarketChart = lazy(() => import("@/components/CannabisMarketChart"));
import { Link, useLocation } from "react-router-dom";
import { HeroCarousel } from "@/components/HeroCarousel";
import { LocalMapSection } from "@/components/LocalMapSection";
import { BrisaCTAGate } from "@/components/BrisaCTAGate";
import triagemPatient from "@/assets/triagem-patient.webp";
import consultaChat from "@/assets/consulta-chat.webp";
import triagemForm from "@/assets/triagem-form.webp";
import testimonialMaria from "@/assets/testimonial-maria.webp";
import testimonialRoberto from "@/assets/testimonial-roberto.webp";
import testimonialJuliana from "@/assets/testimonial-juliana.webp";
import testimonialAntonio from "@/assets/testimonial-antonio.webp";
import { GlobalComplianceBadge } from "@/components/GlobalComplianceBadge";
import { PWAInstallSection } from "@/components/PWAInstallSection";
import WhatsAppButton from "@/components/WhatsAppButton";
import { generateBrisaWhatsAppURL, trackBrisaClick } from "@/lib/whatsapp-brisa";
import { ScientificBadge } from "@/components/ScientificBadge";
import { ProtocolCalculator } from "@/components/ProtocolCalculator";
import { EbookGate } from "@/components/EbookGate";
import DrEdilsonPhoto from "@/assets/dr-edilson-bezerra.jpg";
import { EdilsonOnNotice } from "@/components/EdilsonOnNotice";
import { RecoverableRender } from "@/lib/runtime-recovery";
import { DoctorsOnlineWidget } from "@/components/DoctorsOnlineWidget";
import { HomeFAQ } from "@/components/HomeFAQ";
import { useIsMobile } from "@/hooks/use-mobile";
import { EmergencyCTA } from "@/components/EmergencyCTA";
import { WelcomeMascotSplash } from "@/components/WelcomeMascotSplash";

import { TrustBadges } from "@/components/TrustBadges";
import { RegulatoryHomeCard, RegulatoryAiFloatingButton } from "@/components/regulatory/RegulatoryAiModal";


import { useEffect } from "react";

const fadeUp = {
  hidden: { opacity: 0, y: 40 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.7 } },
};
const fadeUpMobile = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.45 } },
};
const stagger = { visible: { transition: { staggerChildren: 0.12 } } };

const steps = [
  { n: "1", title: "Escolha o especialista", desc: "Navegue por especialidades médicas, consulte qualificações e verifique o registro profissional no CFM.", img: triagemPatient },
  { n: "2", title: "Pré-entrevista clínica", desc: "Preencha um questionário prévio rápido com seu histórico e principais queixas de saúde.", img: triagemForm },
  { n: "3", title: "Pagamento seguro", desc: "Processamento transparente com confirmação instantânea via Mercado Pago.", img: consultaChat },
  { n: "4", title: "Teleconsulta médica", desc: "Atendimento humanizado com médico habilitado por chat seguro ou videoconferência.", img: triagemPatient },
  { n: "5", title: "Receita médica digital", desc: "Receba sua receita médica digital válida em todo o Brasil para dispensação ou importação legal, se indicada.", img: triagemPatient },
];

const GOOGLE_REVIEWS_URL = "https://www.google.com/search?q=Planta+y+Raiz+Ltda+Coment%C3%A1rios";

const testimonialData = [
  {
    name: "Maria S.",
    age: "62 anos",
    city: "São Paulo, SP",
    date: "Março 2026",
    condition: "Artrite Reumatoide",
    quote: "O acompanhamento médico individualizado e o ajuste da conduta terapêutica me proporcionaram mais conforto articular e qualidade de vida na minha rotina.",
    image: testimonialMaria,
    googleReviewUrl: GOOGLE_REVIEWS_URL,
  },
  {
    name: "Roberto A.",
    age: "45 anos",
    city: "Curitiba, PR",
    date: "Fevereiro 2026",
    condition: "Epilepsia refratária",
    quote: "A atenção dedicada do especialista e o acompanhamento próximo trouxeram mais estabilidade ao tratamento do meu filho, com excelente suporte da equipe.",
    image: testimonialRoberto,
    googleReviewUrl: GOOGLE_REVIEWS_URL,
  },
  {
    name: "Juliana M.",
    age: "34 anos",
    city: "Belo Horizonte, MG",
    date: "Janeiro 2026",
    condition: "Ansiedade e Insônia",
    quote: "A teleconsulta foi muito esclarecedora. O médico avaliou todo meu histórico com calma e estruturou um plano terapêutico integrativo que melhorou minhas noites.",
    image: testimonialJuliana,
    googleReviewUrl: GOOGLE_REVIEWS_URL,
  },
  {
    name: "Antônio R.",
    age: "71 anos",
    city: "Rio de Janeiro, RJ",
    date: "Dezembro 2025",
    condition: "Doença de Parkinson",
    quote: "A facilidade da telemedicina para quem tem mobilidade reduzida é excelente. O médico foi muito atencioso na revisão das minhas medicações.",
    image: testimonialAntonio,
    googleReviewUrl: GOOGLE_REVIEWS_URL,
  },
];


const Index = () => {
  const isMobile = useIsMobile();
  const heroFadeUp = isMobile ? fadeUpMobile : fadeUp;

  useEffect(() => {
    // Título da página é gerenciado por DynamicSEOHead/OpenGraphHead (rota-aware) — evita duplicação.
    // ManyChat widget (ID 11227069) é injetado centralizadamente via <ManyChatWidget /> após consentimento LGPD.
  }, []);

  // Deep link para âncoras da landing (ex.: /#orientacao-tecnica vindo da vitrine).
  const { hash } = useLocation();
  useEffect(() => {
    if (!hash) return;
    const id = decodeURIComponent(hash.slice(1));
    let tries = 0;
    const timer = window.setInterval(() => {
      const el = document.getElementById(id);
      tries += 1;
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
        window.clearInterval(timer);
      } else if (tries > 20) {
        window.clearInterval(timer);
      }
    }, 150);
    return () => window.clearInterval(timer);
  }, [hash]);

  return (
    <div className="min-h-dvh bg-background w-full overflow-x-hidden">
      <Navbar />


      {/* Hero Section - Otimizado para Mobile/Desktop */}
      <section className="home-hero hero-glow min-h-[70dvh] lg:min-h-[85dvh] flex items-start overflow-hidden pb-12 md:pb-24">
        <div className="container mx-auto px-4 sm:px-6 lg:px-10 xl:px-16 2xl:px-24 relative z-10 w-full">
          <div className="grid lg:grid-cols-2 gap-4 sm:gap-6 lg:gap-14 items-start">
            
            {/* Text Content */}
            <motion.div initial="hidden" animate="visible" variants={stagger} className="flex flex-col justify-center pt-2 sm:pt-3 md:pt-0">

              <motion.h1 
                variants={heroFadeUp} 
                className="text-[clamp(2rem,6vw+0.5rem,4.5rem)] font-display font-black leading-[0.95] mb-4 tracking-tight"
              >
                <span className="text-gradient-green">Mais que acesso,</span>
                <br />
                <span className="text-gradient-purple animate-[starPulse_3s_ease-in-out_infinite] hover:scale-[2] transition-transform duration-700 ease-in-out origin-left inline-block cursor-pointer drop-shadow-[0_0_20px_hsl(280,80%,65%)] hover:drop-shadow-[0_0_40px_hsl(280,80%,75%)]">Equidade.</span>
              </motion.h1>

              <motion.div variants={heroFadeUp} className="max-w-2xl mb-4">
                <div className="text-base md:text-lg text-muted-foreground leading-relaxed font-medium">
                  Democratizando a telemedicina e terapias canabinoides para transformar vidas, no mundo todo. 🌎<span className="inline-flex align-middle ml-1"><GlobalComplianceBadge /></span>
                </div>
              </motion.div>

              {/* Acréscimo 14/12: triagem rápida e WhatsApp com a Enfª Brisa (linguagem informativa, sem promessa de resultado) */}
              <motion.div variants={heroFadeUp} className="max-w-2xl mb-5">
                <p className="inline-flex items-center rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-[11px] font-bold text-primary mb-3">
                  Telemedicina legal no Brasil · médicos com CRM ativo
                </p>
                <p className="text-base md:text-lg font-bold text-foreground mb-3">
                  Dor crônica, ansiedade ou insônia: entenda o próximo passo do seu cuidado.
                </p>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <a
                    href="/orientacao-tecnica"
                    onClick={() => trackBrisaClick("capa_triagem_rapida")}
                    className="inline-flex items-center justify-center gap-2 rounded-2xl bg-primary px-5 h-12 text-sm font-black text-primary-foreground shadow-lg shadow-primary/30 hover:bg-primary/90 transition-all"
                  >
                    Fazer Triagem com a Enfª Brisa <ArrowRight size={16} />
                  </a>
                  <a
                    href={generateBrisaWhatsAppURL({ section: "capa" })}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => trackBrisaClick("capa_whatsapp")}
                    className="inline-flex items-center justify-center gap-2 rounded-2xl border border-primary/40 bg-background/60 px-5 h-12 text-sm font-bold text-foreground hover:bg-primary/10 transition-all"
                  >
                    Falar com a Enfª Brisa no WhatsApp
                  </a>
                </div>
                <p className="mt-2 text-[11px] text-muted-foreground">
                  Sem cadastro longo no início · Orientação transparente · A Orientação Técnica (R$ 30) é só o início do cuidado
                </p>
              </motion.div>

              {/* Texto institucional - visível apenas em desktop */}
              <motion.div 
                variants={fadeUp} 
                className="hidden lg:block max-w-2xl mb-2 relative"
              >
                <div className="absolute -inset-4 bg-gradient-to-r from-primary/10 via-[hsl(280,80%,65%)]/8 to-[hsl(190,90%,50%)]/10 rounded-2xl blur-xl"></div>
                <p className="relative leading-[1.8] font-display font-black text-xl xl:text-2xl 2xl:text-[1.7rem] tracking-wide">
                  <span className="text-primary drop-shadow-[0_0_8px_hsl(142,70%,45%/0.4)]">Telemedicina e Saúde Integrativa com Rigor Clínico no Brasil.</span>{' '}
                  <span className="text-[hsl(25,95%,60%)] drop-shadow-[0_0_8px_hsl(25,95%,60%/0.3)]">A Planta y Raíz promove a equidade</span>{' '}
                  <span className="text-[hsl(280,80%,65%)] drop-shadow-[0_0_8px_hsl(280,80%,65%/0.3)]">no acesso a médicos habilitados e orientação especializada,</span>{' '}
                  <span className="text-[hsl(190,90%,50%)] drop-shadow-[0_0_8px_hsl(190,90%,50%/0.3)]">com relatório educativo disponível ao final; a revisão médica é feita em seguida</span>{' '}
                  <span className="text-[hsl(45,90%,55%)] drop-shadow-[0_0_8px_hsl(45,90%,55%/0.3)]">por R$ 30,</span>{' '}
                  <span className="text-[hsl(340,85%,60%)] drop-shadow-[0_0_10px_hsl(340,85%,60%/0.4)]">em estrita conformidade com o CFM nº 2.314/2022 e ANVISA RDC 660/2022.</span>
                </p>
              </motion.div>
            </motion.div>

            {/* Phone Mockup Area */}
            <motion.div
              className="relative flex flex-col justify-center items-center gap-4 sm:gap-5 lg:gap-6"
              initial={isMobile ? { opacity: 0, scale: 0.96, y: 20 } : { opacity: 0, scale: 0.8, y: 100 }}
              animate={{ opacity: 1, scale: 1, y: 0 }} 
              transition={{ duration: isMobile ? 0.45 : 1, delay: 0.15, ease: "easeOut" }}
            >
              {/* Cadastro e triagem — CTA principal acima do mockup */}
              <div className="flex justify-center self-center">
              <Link to="/orientacao-tecnica">
                  <motion.span 
                    className="inline-flex items-center justify-center gap-1.5 bg-primary text-primary-foreground rounded-full px-6 py-2.5 text-sm font-black hover:bg-primary/90 transition-all transform hover:scale-105 cursor-pointer shadow-xl shadow-primary/30 w-full sm:w-auto"
                    animate={{ scale: [1, 1.05, 1] }}
                    transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }}
                  >
                    <UserPlus size={20} />
                    INICIAR ORIENTAÇÃO TÉCNICA · R$ 30
                  </motion.span>
                </Link>
              </div>

              <div className="relative group w-full flex flex-col items-center mt-2 sm:mt-3 lg:mt-0">
                <div className="relative scale-90 sm:scale-100 transition-transform duration-500">
                  <div className="absolute -inset-10 bg-gradient-to-r from-primary/20 to-secondary/20 rounded-full blur-[80px] opacity-40 group-hover:opacity-70 transition duration-1000"></div>
                  <div className="relative z-10">
                    <HeroCarousel />
                  </div>
                </div>
                {/* Texto institucional abaixo do carrossel - apenas mobile */}
                <p className="mt-8 text-center leading-relaxed font-display font-bold text-[clamp(0.85rem,2vw,1.1rem)] max-w-full lg:hidden mx-auto px-4 bg-card/30 p-6 rounded-3xl border border-border/50 backdrop-blur-sm">
                  <span className="text-primary">Telemedicina e Saúde Integrativa com Rigor Clínico no Brasil.</span>{' '}
                  <span className="text-[hsl(25,95%,60%)]">a Planta y Raiz está Promovendo a Equidade</span>{' '}
                  <span className="text-[hsl(280,80%,65%)]">e Realmente democratizando o acesso ao tratamento,</span>{' '}
                  <span className="text-[hsl(190,90%,50%)]">oferecendo orientação técnica com relatório educativo disponível ao final; a revisão médica é feita em seguida</span>{' '}
                  <span className="text-[hsl(45,90%,55%)]">por R$ 30,</span>{' '}
                  <span className="text-[hsl(340,85%,60%)]">em conformidade com o CFM nº 2.314/2022 e ANVISA RDC 660/2022.</span>
                </p>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* SELOS DE CONFIANÇA & CONFORMIDADE JURÍDICA / INPI */}
      <section className="py-6 bg-background/60">
        <div className="container mx-auto px-4 sm:px-6 lg:px-10 xl:px-16 2xl:px-24">
          <motion.div initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
            <TrustBadges />
          </motion.div>
        </div>
      </section>

      {/* Como Funciona — 5 Passos (logo após texto institucional do Hero) */}
      <section className="section-padding bg-background">
        <div className="container mx-auto px-4 sm:px-6 lg:px-10 xl:px-16 2xl:px-24">
          {/* BOTÃO DE EMERGÊNCIA — acima do título dos 5 Passos */}
          <EmergencyCTA />

          <div className="text-center max-w-3xl mx-auto mb-10 md:mb-16">
            <h2 className="font-display font-black mb-4 md:mb-6">Atendimento em <span className="text-gradient-purple">5 Passos</span></h2>
            <p className="text-muted-foreground font-medium">Atendimento humanizado e orientação ética, da triagem clínica à emissão da receita digital válida.</p>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4 md:gap-6 mb-10">
            {steps.map((step, i) => (
              <motion.div key={i} className="relative p-4 md:p-6 rounded-2xl md:rounded-3xl bg-card/30 border border-border hover:border-primary/20 transition-all group" initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.1 }}>
                <div className="mb-3 md:mb-4 relative h-28 md:h-40 overflow-hidden rounded-xl md:rounded-2xl">
                  <img src={step.img} alt={step.title} width={480} height={326} loading="lazy" decoding="async" className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110" />
                  <div className="absolute top-3 left-3 w-9 h-9 rounded-xl bg-primary flex items-center justify-center text-primary-foreground text-lg font-black shadow-lg">
                    {step.n}
                  </div>
                </div>
                <h3 className="text-sm md:text-base lg:text-lg font-bold mb-1 md:mb-2">{step.title}</h3>
                <p className="text-muted-foreground leading-relaxed text-xs md:text-sm">{step.desc}</p>
              </motion.div>
            ))}
          </div>
          <div className="flex justify-center mb-4">
            <DoctorsOnlineWidget />
          </div>
          <div className="flex justify-center">
            <div className="relative inline-block">
              {/* Pulse verde leve atrás do botão da Enfª Brisa */}
              <span aria-hidden className="pointer-events-none absolute -inset-2 rounded-3xl bg-primary/40 blur-2xl opacity-70 animate-brisa-pulse" />
              <BrisaCTAGate
                href="/orientacao-tecnica"
                newTab={false}
                className="relative inline-flex items-center justify-center text-sm sm:text-base font-black h-12 sm:h-14 px-6 sm:px-8 bg-primary text-primary-foreground hover:bg-primary/90 rounded-2xl shadow-lg shadow-primary/30 transition-all hover:scale-105"
                source="CTA_Index_Hero"
                modalMessage="Antes de entrar na sala virtual, deixe seu contato — assim agilizamos sua Orientação Técnica em Nuvem de apenas R$30 com a Enfª Brisa."
              >
                🎯 Iniciar Orientação Técnica (R$ 30) <ArrowRight size={18} className="ml-2" />
              </BrisaCTAGate>
            </div>
          </div>

          {/* Card do Dr. Edilson reposicionado logo abaixo do botão verde */}
          <div className="relative pt-6 max-w-2xl mx-auto">
            <div className="absolute -inset-6 bg-gradient-to-br from-primary/20 to-[hsl(280,80%,65%)]/20 rounded-3xl blur-3xl opacity-60" />
            <Card className="relative border-primary/30 bg-card/60 backdrop-blur-md rounded-3xl overflow-hidden">
              <CardContent className="p-8 space-y-4">
                <div className="flex items-center gap-4">
                  <div className="w-20 h-20 rounded-2xl overflow-hidden shadow-lg ring-2 ring-primary/40 shrink-0">
                    <img
                      src={BrisaPhoto}
                      alt="Enfª Brisa — assistente virtual, com supervisão técnica da Dra. Suelen Naves Rodrigues, CRM 49354/PR"
                      width={80}
                      height={80}
                      className="w-full h-full object-cover"
                      loading="lazy"
                      decoding="async"
                    />
                  </div>
                  <div>
                    <p className="font-display font-black text-xl">Enfª Brisa</p>
                    <p className="text-xs text-muted-foreground font-bold uppercase tracking-wider">Assistente virtual · supervisão técnica Dra. Suelen Naves Rodrigues</p>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-3 pt-2">
                  <div className="text-center p-3 rounded-xl bg-background/60 border border-border">
                    <p className="text-xl font-black text-primary">R$30</p>
                    <p className="text-[10px] text-muted-foreground font-bold uppercase">Taxa</p>
                  </div>
                  <div className="text-center p-3 rounded-xl bg-background/60 border border-border">
                    <p className="text-xl font-black text-primary">30min</p>
                    <p className="text-[10px] text-muted-foreground font-bold uppercase">Duração</p>
                  </div>
                  <div className="text-center p-3 rounded-xl bg-background/60 border border-border">
                    <p className="text-xl font-black text-primary">Online</p>
                    <p className="text-[10px] text-muted-foreground font-bold uppercase">Supervisão</p>
                  </div>
                </div>
                <div className="pt-2 border-t border-border">
                  <p className="text-xs text-muted-foreground italic leading-relaxed">
                    "Atendo com base científica, escutando cada paciente com empatia. A equidade no acesso à saúde é a nossa missão."
                  </p>
                </div>
                <EdilsonOnNotice />
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      {/* Live Stats - removido a pedido */}

      {/* Dr. Edilson Bezerra — Orientação Técnica Destacada */}
      <section id="orientacao-tecnica" className="scroll-mt-24 md:scroll-mt-28 section-padding bg-gradient-to-br from-primary/10 via-background to-[hsl(280,80%,65%)]/10 border-y border-primary/20">
        <div className="container mx-auto px-4 sm:px-6 lg:px-10 xl:px-16 2xl:px-24">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="max-w-3xl mx-auto"
          >
            <div className="space-y-5">
              <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-primary/15 border border-primary/30 text-xs font-black uppercase tracking-wider text-primary">
                🌿 Fundador e CEO · Orientação Técnica
              </span>
            <h2 className="font-display font-black text-3xl md:text-5xl leading-tight">
                Orientação e Avaliação Técnica com{" "}
                <span className="text-gradient-green">Enfª Brisa</span>
              </h2>
              <p className="text-base md:text-lg text-muted-foreground leading-relaxed">
                Triagem e educação em saúde sobre a sua necessidade antes da consulta real. Quem conduz a sala é a <strong>Enfª Brisa, assistente virtual</strong>, com <strong>supervisão técnica da Dra. Suelen Naves Rodrigues (CRM 49354/PR)</strong>. A revisão médica do relatório é feita em seguida. As orientações se apoiam em evidências científicas publicadas e terminam com um encaminhamento ao médico prescritor mais indicado da nossa vitrine.
              </p>
              <ul className="space-y-2 text-sm text-muted-foreground">
                <li className="flex items-start gap-2"><Leaf size={16} className="text-primary mt-0.5 shrink-0" /> Triagem individual personalizada com Enfª Brisa</li>
                <li className="flex items-start gap-2"><Leaf size={16} className="text-primary mt-0.5 shrink-0" /> Pagamento seguro via Pix com confirmação automática</li>
                <li className="flex items-start gap-2"><Leaf size={16} className="text-primary mt-0.5 shrink-0" /> 30 minutos de orientação educativa baseada em evidências</li>
                <li className="flex items-start gap-2"><Leaf size={16} className="text-primary mt-0.5 shrink-0" /> Encaminhamento ao médico prescritor mais indicado por especialidade e patologia</li>
                <li className="flex items-start gap-2"><Leaf size={16} className="text-primary mt-0.5 shrink-0" /> Relatório educativo em PDF ao final, com revisão médica em seguida</li>
                <li className="flex items-start gap-2"><Leaf size={16} className="text-primary mt-0.5 shrink-0" /> Esclarecimentos sobre os trâmites legais de importação pela RDC 660/2022 da ANVISA</li>
              </ul>
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] leading-relaxed text-amber-100/90">
                ⚖️ <strong>Aviso Legal:</strong> A Orientação Técnica <strong>não é consulta</strong>: não emite receitas, não prescreve nem indica medicamentos ou doses e não fornece diagnósticos. O serviço consiste exclusivamente em <strong>triagem e orientação técnica educativa</strong>, com entrega de <strong>relatório educativo disponível ao final; a revisão médica é feita em seguida</strong>. Para prescrições, o paciente é encaminhado a profissional habilitado.
              </div>
              {/* Ordem oficial: Triagem (Enfª Brisa) → Pagamento (Pix Seguro) → Sala Dr. Edilson ON */}
              <div className="grid grid-cols-3 gap-2 p-3 rounded-2xl bg-background/40 border border-primary/20">
                <div className="text-center">
                  <div className="text-2xl mb-1">👩‍⚕️</div>
                  <p className="text-[10px] font-black uppercase tracking-wider text-primary">1. Triagem</p>
                  <p className="text-[10px] text-muted-foreground">com a Enfª Brisa</p>
                </div>
                <div className="text-center">
                  <div className="text-2xl mb-1">🔒</div>
                  <p className="text-[10px] font-black uppercase tracking-wider text-primary">2. Pagamento</p>
                  <p className="text-[10px] text-muted-foreground">seguro R$ 30</p>
                </div>
                <div className="text-center">
                  <div className="text-2xl mb-1">⚕️</div>
                  <p className="text-[10px] font-black uppercase tracking-wider text-primary">3. Sala</p>
                  <p className="text-[10px] text-muted-foreground">com Enfª Brisa</p>
                </div>
              </div>
              <div className="flex justify-center pt-4">
                <div className="relative">
                  {/* Pulse verde leve atrás do CTA da Brisa (Triagem) */}
                  <span aria-hidden className="pointer-events-none absolute -inset-3 rounded-3xl bg-primary/40 blur-2xl opacity-70 animate-brisa-pulse" />
                  <BrisaCTAGate
                    href="/orientacao-tecnica"
                    newTab={false}
                    className="relative inline-flex items-center justify-center text-sm sm:text-base font-black h-14 sm:h-16 px-8 sm:px-10 bg-primary text-primary-foreground hover:bg-primary/90 rounded-2xl shadow-xl shadow-primary/30 hover:scale-105 transition-all"
                    source="CTA_DrEdilson_Triagem"
                    modalMessage="Antes de entrar na sala virtual, deixe seu contato — garantimos sua Orientação Técnica em Nuvem de R$30 com a Enfª Brisa."
                  >
                    💬 Iniciar Orientação Técnica em Nuvem (R$ 30) <ArrowRight size={20} className="ml-2" />
                  </BrisaCTAGate>
                </div>
              </div>

              <p className="text-xs text-muted-foreground italic">
                * Fluxo exclusivo deste card: <strong>Enfª Brisa (triagem) → Pix Seguro Mercado Pago (pagamento) → Sala com a Enfª Brisa</strong>. A sala só abre depois que o Mercado Pago confirma o pagamento. Pacientes internacionais: US$10.
              </p>
            </div>
          </motion.div>
        </div>
      </section>

      {/* 5 Passos movido para logo após o Hero */}
      {/* Patologias section follows */}

      {/* Seleção de Patologias */}
      <section className="section-padding bg-background">
        <div className="container mx-auto px-4 sm:px-6 lg:px-10 xl:px-16 2xl:px-24">
          <div className="text-center max-w-3xl mx-auto mb-10">
            <h2 className="font-display font-black mb-4">
              Selecione as suas <span className="text-gradient-green">patologias</span>
            </h2>
            <p className="text-muted-foreground font-medium">
              Consulte médicos habilitados para avaliação clínica individualizada. O uso terapêutico de fitocanabinoides depende de indicação médica profissional e prescrição individualizada.
            </p>
            <p className="text-base text-muted-foreground mt-2">
              Para qual condição de saúde você busca orientação médica?
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-3 max-w-4xl mx-auto">
            {[
              { name: "Alcoolismo", bg: "bg-emerald-600", shadow: "shadow-emerald-600/30" },
              { name: "Alzheimer", bg: "bg-violet-600", shadow: "shadow-violet-600/30" },
              { name: "Perda de peso", bg: "bg-amber-500", shadow: "shadow-amber-500/30" },
              { name: "Obesidade", bg: "bg-orange-600", shadow: "shadow-orange-600/30" },
              { name: "Anorexia", bg: "bg-rose-500", shadow: "shadow-rose-500/30" },
              { name: "Ansiedade", bg: "bg-sky-500", shadow: "shadow-sky-500/30" },
              { name: "Autismo", bg: "bg-indigo-500", shadow: "shadow-indigo-500/30" },
              { name: "Crohn", bg: "bg-teal-600", shadow: "shadow-teal-600/30" },
              { name: "Depressão", bg: "bg-blue-600", shadow: "shadow-blue-600/30" },
              { name: "Dores", bg: "bg-red-500", shadow: "shadow-red-500/30" },
              { name: "Epilepsia", bg: "bg-purple-600", shadow: "shadow-purple-600/30" },
              { name: "Enxaqueca", bg: "bg-fuchsia-500", shadow: "shadow-fuchsia-500/30" },
              { name: "Fibromialgia", bg: "bg-pink-500", shadow: "shadow-pink-500/30" },
              { name: "Insônia", bg: "bg-cyan-600", shadow: "shadow-cyan-600/30" },
              { name: "Intestino irritável", bg: "bg-lime-600", shadow: "shadow-lime-600/30" },
              { name: "Tabagismo", bg: "bg-yellow-600", shadow: "shadow-yellow-600/30" },
              { name: "TDAH", bg: "bg-blue-500", shadow: "shadow-blue-500/30" },
              { name: "Parkinson", bg: "bg-green-700", shadow: "shadow-green-700/30" },
            ].map((item, index) => (
              <Link
                key={item.name}
                to={`/telemedicina`}
                onClick={() => sessionStorage.setItem("triage_condition", item.name)}
                className={`px-3 py-2 md:px-5 md:py-3 rounded-full ${item.bg} text-white font-bold text-xs md:text-sm shadow-lg ${item.shadow} hover:scale-105 transition-all duration-300 hover:animate-none`}
                style={{
                  animation: `twinkle ${6 + (index % 5) * 1.5}s ease-in-out ${(index * 0.8) % 7}s infinite`,
                }}
              >
                {item.name}
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Calculadora de Protocolo — lead-gate público (Item E auditoria) */}
      <div id="triagem-rapida" className="scroll-mt-28">
        <ProtocolCalculator />
      </div>

      {/* Depoimentos (imagens ilustrativas) */}
      <section className="section-padding bg-card/10 border-y border-border">
        <div className="container mx-auto px-4 sm:px-6 lg:px-10 xl:px-16 2xl:px-24">
          <div className="text-center max-w-3xl mx-auto mb-10 md:mb-16">
            <h2 className="font-display font-black mb-4 md:mb-6"><span className="text-gradient-green">Depoimentos</span></h2>
            <p className="text-muted-foreground font-medium">Vidas transformadas pela cannabis medicinal com acompanhamento profissional.</p>
          </div>
          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
            {testimonialData.map((t, i) => (
              <motion.div 
                key={i} 
                className="relative p-6 rounded-3xl bg-background/60 border border-border hover:border-primary/30 transition-all backdrop-blur-sm"
                initial={{ opacity: 0, y: 30 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.15 }}
              >
                <Quote size={24} className="text-primary/30 mb-4" />
                <p className="text-sm text-muted-foreground leading-relaxed mb-6 italic">"{t.quote}"</p>
                <div className="flex items-center gap-3">
                  <img 
                    src={t.image} 
                    alt={t.name}
                    width={48}
                    height={48}
                    loading="lazy"
                    decoding="async"
                    className="w-12 h-12 rounded-full object-cover border-2 border-primary/30"
                  />
                  <div>
                    <p className="text-sm font-bold text-foreground">{t.name}, {t.age}</p>
                    <p className="text-[11px] text-muted-foreground">{t.city} • {t.date}</p>
                    <p className="text-xs text-primary font-semibold mt-0.5">{t.condition}</p>
                    {t.googleReviewUrl && (
                      <a
                        href={t.googleReviewUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[10px] text-amber-400 font-bold mt-1 hover:underline"
                        aria-label={`Ver avaliação de ${t.name} no Google`}
                      >
                        ⭐⭐⭐⭐⭐ ver no Google
                      </a>
                    )}
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
          <p className="text-[11px] text-muted-foreground/75 text-center mt-6 max-w-2xl mx-auto leading-relaxed">
            * Os relatos acima refletem experiências individuais de pacientes acompanhados por médicos cadastrados. A conduta terapêutica e os resultados dependem exclusivamente de avaliação médica individualizada e não constituem garantia de desfecho clínico.
          </p>
          <p className="text-[11px] text-muted-foreground/75 text-center mt-2">Imagens ilustrativas.</p>
          <div className="flex justify-center mt-10">
            <Button
              size="lg"
              className="text-sm font-black h-14 px-8 bg-white text-gray-900 hover:bg-gray-100 rounded-2xl shadow-xl border border-border hover:scale-105 transition-all"
              asChild
            >
              <a
                href="https://www.google.com/search?sca_esv=b297bba60c9ca3dc&hl=pt-BR&sxsrf=ANbL-n6Z2aCE3ZjDH4pHrO9dp9YGu-2Isg:1778132928455&si=AL3DRZEsmMGCryMMFSHJ3StBhOdZ2-6yYkXd_doETEE1OR-qOX0TncgJDneqpWemRGvKjzMcejuZczqD7sw4j1K2gfBOmO8mPD7Hql21K2gCtfJ5fPIHTN41mSZHq7nPlncrMwlx4nDLm7uMj-GbSdxRr3IXPi_rYg%3D%3D&q=Planta+y+Raiz+Ltda+Coment%C3%A1rios&sa=X&ved=2ahUKEwi6nMGsvaaUAxX7mZUCHddCNR4Q0bkNegQIIhAF"
                target="_blank"
                rel="noopener noreferrer"
              >
                <svg className="w-5 h-5 mr-2" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                </svg>
                Deixe sua avaliação
              </a>
            </Button>
          </div>
        </div>
      </section>

      {/* Guia Regulatório e Direitos do Paciente (IA Tira-Dúvidas Anvisa/STJ) */}
      <RegulatoryHomeCard />

      {/* FAQ Home com Schema.org FAQPage para rich snippets do Google */}
      <HomeFAQ />

      {/* Showcase da Biblioteca Científica (40k+ estudos PubMed) */}
      <ScientificBadge />

      {/* Ebook Gate — lead capture Nome + WhatsApp (Item F auditoria) */}
      <EbookGate />

      {/* Instalação do App PWA - Dr. Verdinho na tela inicial */}
      <PWAInstallSection />

      {/* Mercado Cannabis Medicinal - Projeção Interativa */}
      <RecoverableRender sourceRef="home-cannabis-market-chart">
        <Suspense fallback={<div className="py-20 text-center text-muted-foreground text-sm">Carregando dados do mercado...</div>}>
          <CannabisMarketChart />
        </Suspense>
      </RecoverableRender>

      <LocalMapSection />

      <Footer />

      {/* Botão flutuante da Enfermeira Brisa (WhatsApp) */}
      <WhatsAppButton />

      {/* Botão flutuante do Guia Regulatório & Direitos do Paciente */}
      <RegulatoryAiFloatingButton />
    </div>
  );
};

export default Index;
