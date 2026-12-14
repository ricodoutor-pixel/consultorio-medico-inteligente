import { publicPracticeAreas, primaryPracticeArea } from "@/lib/practice-areas";
import { Fragment, useState, useEffect, useMemo } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Star, ArrowRight, ArrowLeft, Clock, MessageSquare, Phone, Zap, Video, FileText, ShieldCheck, Loader2, Search, X, Calendar } from "lucide-react";
import { OnlineStatusIndicator } from "@/components/OnlineStatusIndicator";
import { DoctorFreeAlertButton } from "@/components/agenda/DoctorFreeAlertButton";
import { DoctorVIPSeal } from "@/components/doctor/DoctorVIPSeal";
import { CountryFlag } from "@/components/CountryFlag";
import { motion } from "framer-motion";
import { categories, COUNCIL_CONFIG } from "@/data/professional-config";
import type { Professional } from "@/types/professional";
import { useRealProfessionals } from "@/hooks/useRealProfessionals";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import DoctorsNearMeMap from "@/components/doctors/DoctorsNearMeMap";
import { DoctorServiceMenu } from "@/components/doctor/DoctorServiceMenu";
import { SERVICE_MENU, PREMIUM_SUGGESTED_PRICE, formatBRL } from "@/lib/pricing";
import { buildDoctorDescription, buildDoctorTitle, buildPhysicianJsonLd, buildProfessionalDescription, buildProfessionalTitle, councilOfCategory } from "@/lib/doctor-seo";
import { cityPageForDoctor } from "@/data/cidades";
import { conditionsForDoctor, CONDITION_AREAS } from "@/lib/condition-doctors";
import { publicPracticeAreas } from "@/lib/practice-areas";

// Botões de sintoma (14/12): filtram só pelas áreas que constam no cadastro do médico.
const SYMPTOM_CHIPS: Array<{ slug: string; label: string }> = [
  { slug: "insonia", label: "Insônia" },
  { slug: "ansiedade", label: "Ansiedade" },
  { slug: "dor-cronica", label: "Dor crônica" },
  { slug: "fibromialgia", label: "Fibromialgia" },
  { slug: "autismo", label: "Autismo" },
  { slug: "parkinson", label: "Parkinson" },
  { slug: "epilepsia", label: "Epilepsia" },
];
import { CONDITIONS } from "@/data/condicoes";

const fadeUp = { hidden: { opacity: 0, y: 30 }, visible: { opacity: 1, y: 0, transition: { duration: 0.5 } } };
const stagger = { visible: { transition: { staggerChildren: 0.08 } } };

const BRISA_WHATSAPP = "5511991363154";

/**
 * Always keep exactly 3 professionals "online".
 * Dr. Edilson (med-0) is ALWAYS online.
 * The other 2 rotate every 60 minutes based on the current hour.
 */
function useRotatingOnline(base: Professional[]): Professional[] {
  const [tick, setTick] = useState(() => Math.floor(Date.now() / 3600000));

  useEffect(() => {
    const interval = setInterval(() => {
      setTick(Math.floor(Date.now() / 3600000));
    }, 10000);
    return () => clearInterval(interval);
  }, []);

  return useMemo(() => {
    // Read card overrides set by Admin
    let cardOverrides: Record<string, boolean> = {};
    try {
      cardOverrides = JSON.parse(localStorage.getItem('doctor_card_overrides') || '{}');
    } catch (e) {}

    // Filter out doctors blocked/turned OFF by admin
    const visibleDocs = base.filter((p) => Boolean(p) && cardOverrides[p.id] !== false);

    // Presença só do servidor (botão ON + batimento recente; amarelo = em consulta paga agora).
    // Nada de status guardado no navegador nem médico forçado online.
    return visibleDocs;
  }, [base, tick]);
}


const WhatsAppContactButton = ({ name, className = "" }: { name: string; className?: string }) => {
  const message = encodeURIComponent(`Olá Enfermeira Brisa, meu nome é ___, eu gostaria de agendar uma consulta com ${name}`);
  return (
    <a
      href={`https://wa.me/${BRISA_WHATSAPP}?text=${message}`}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
    >
      <Button variant="outline" className="w-full text-sm font-black border-primary text-primary hover:bg-primary/10 rounded-xl gap-2">
        <Phone size={14} /> Agendar via WhatsApp
      </Button>
    </a>
  );
};


/** Tags elegantes da vitrine padronizada exibidas no card do profissional. */
// Cartões médicos mostram só consultas; a Orientação Técnica (R$ 30) é exclusiva da Enfª Brisa.
const DOCTOR_CARD_SERVICES = SERVICE_MENU.filter((s) => s.sku !== "orientacao_tecnica");
const DOCTOR_CARD_FROM_PRICE = SERVICE_MENU.find((s) => s.sku === "consulta_chat")?.price ?? 100;

// Premium: valor do próprio médico (R$ 100 a R$ 2.000), o mesmo que o servidor cobra; senão o sugerido (03/12/2026).
const premiumOf = (custom?: number) => {
  const v = Number(custom || 0);
  return v >= 100 && v <= 2000 ? v : PREMIUM_SUGGESTED_PRICE;
};

// Links internos da página do médico (03/12/2026): cidade e condições que ele atende pelo cadastro.
const DoctorRelatedLinks = ({ proId }: { proId: string }) => {
  const city = cityPageForDoctor(proId);
  const conds = conditionsForDoctor(proId).filter((slug) => CONDITIONS[slug]);
  if (!city && !conds.length) return null;
  return (
    <div className="mt-4 text-xs text-muted-foreground space-y-1">
      {city && (
        <p>
          Atende online a partir de{" "}
          <Link to={`/medicos-canabidiol/${city.slug}`} className="text-primary hover:underline">{city.name}</Link>, para todo o Brasil.
        </p>
      )}
      {conds.length > 0 && (
        <p>
          Áreas do cadastro:{" "}
          {conds.map((slug, i) => (
            <span key={slug}>
              {i > 0 && ", "}
              <Link to={`/tratamentos/${slug}`} className="text-primary hover:underline">
                {CONDITIONS[slug].h1.split(" e cannabis")[0]}
              </Link>
            </span>
          ))}
        </p>
      )}
    </div>
  );
};

const ServiceTagsRow = ({ premiumPrice }: { premiumPrice?: number }) => (

  <div className="flex flex-wrap gap-1 mb-3">
    {DOCTOR_CARD_SERVICES.map((s) => (
      <span
        key={s.sku}
        className="px-2 py-0.5 rounded-full text-[10px] font-bold border border-primary/20 bg-primary/5 text-primary"
      >
        {s.name} · {formatBRL(s.sku === "consulta_premium" ? premiumOf(premiumPrice) : s.price)}
      </span>
    ))}
  </div>
);


const ProfessionalDetail = ({ id, professionals }: { id: string; professionals: Professional[] }) => {
  const navigate = useNavigate();
  const pro = professionals.find((p) => p.id === id || p.dbId === id || (p.dbId && `db-${p.dbId}` === id));

  useEffect(() => {
    if (!pro) return;
    const doctorSpecialty = publicPracticeAreas(pro.tags)[0] || (pro.category === "Médicos Prescritores" ? "Clínica Geral e Saúde Integrativa" : pro.category);
    // Médicos (CRM): título/descrição/JSON-LD do padrão aprovado em 03/12 (src/lib/doctor-seo.ts).
    const isPhysician = pro.category === "Médicos Prescritores" && (pro.councilLabel ?? "CRM") === "CRM";
    // Sem CRM (CRMV, CRO, CRP...): nunca "médico" nem "CRM" no título (03/12/2026).
    const council = councilOfCategory(pro.category);
    const pageTitle = isPhysician || !council ? buildDoctorTitle(pro.name, doctorSpecialty) : buildProfessionalTitle(pro.name);
    document.title = pageTitle;

    const setMeta = (attr: "name" | "property", key: string, content: string) => {
      let el = document.querySelector(`meta[${attr}="${key}"]`);
      if (!el) {
        el = document.createElement("meta");
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.setAttribute("content", content);
    };

    let desc = isPhysician || !council
      ? buildDoctorDescription(pro.name, pro.crm)
      : buildProfessionalDescription(pro.name, council, pro.crm);
    if (desc.length > 155) {
      desc = desc.slice(0, 152) + "...";
    }
    setMeta("name", "description", desc);
    setMeta("name", "keywords", `${pro.name}, ${pro.crm || ""}, ${doctorSpecialty}, telemedicina, consulta online, Planta y Raiz`);
    setMeta("property", "og:title", pageTitle);
    setMeta("property", "og:description", desc);
    setMeta("property", "og:url", `https://plantayraiz.com.br/profissionais/${pro.id}`);
    if (pro.imageUrl) {
      const fullImg = pro.imageUrl.startsWith("http") ? pro.imageUrl : `https://plantayraiz.com.br${pro.imageUrl}`;
      setMeta("property", "og:image", fullImg);
    }
    setMeta("name", "twitter:title", pageTitle);
    setMeta("name", "twitter:description", desc);

    let canonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.setAttribute("rel", "canonical");
      document.head.appendChild(canonical);
    }
    canonical.href = `https://plantayraiz.com.br/profissionais/${pro.id}`;

    // Injeta Schema.org JSON-LD para indexação e rich snippets do Google
    const isVet = pro.category.toLowerCase().includes("veterinário");
    const profileUrl = `https://plantayraiz.com.br/profissionais/${pro.id}`;
    const profileImage = pro.imageUrl ? (pro.imageUrl.startsWith("http") ? pro.imageUrl : `https://plantayraiz.com.br${pro.imageUrl}`) : undefined;
    const jsonLd = isPhysician ? buildPhysicianJsonLd({
      name: pro.name,
      specialty: doctorSpecialty,
      crm: pro.crm,
      url: profileUrl,
      image: profileImage,
      bio: pro.bio,
      instagramUrl: pro.instagramUrl,
      websiteUrl: pro.websiteUrl,
      rating: pro.rating !== null && (pro.ratingCount ?? 0) >= 5 ? { value: pro.rating, count: pro.ratingCount ?? 0 } : null,
    }) : {
      "@context": "https://schema.org",
      "@type": isVet ? "VeterinaryCare" : "Physician",
      "@id": `https://plantayraiz.com.br/profissionais/${pro.id}#profile`,
      "name": pro.name,
      "description": pro.bio,
      "url": `https://plantayraiz.com.br/profissionais/${pro.id}`,
      "image": pro.imageUrl ? (pro.imageUrl.startsWith("http") ? pro.imageUrl : `https://plantayraiz.com.br${pro.imageUrl}`) : undefined,
      "medicalSpecialty": doctorSpecialty,
      "identifier": pro.crm ? {
        "@type": "PropertyValue",
        "name": pro.councilLabel || (isVet ? "CRMV" : "CRM"),
        "value": pro.crm
      } : undefined,
      "aggregateRating": pro.rating !== null && (pro.ratingCount ?? 0) >= 5 ? {
        "@type": "AggregateRating",
        "ratingValue": pro.rating,
        "reviewCount": pro.ratingCount,
        "bestRating": 5,
        "worstRating": 1
      } : undefined,
      "priceRange": "R$ 90 - R$ 180",
      "telephone": pro.whatsapp ? `+${pro.whatsapp}` : "+5511991363154",
      "address": {
        "@type": "PostalAddress",
        "addressCountry": "BR"
      }
    };

    let script = document.getElementById("doctor-schema-jsonld") as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement("script");
      script.id = "doctor-schema-jsonld";
      script.type = "application/ld+json";
      document.head.appendChild(script);
    }
    script.textContent = JSON.stringify(jsonLd);

    return () => {
      const el = document.getElementById("doctor-schema-jsonld");
      if (el) el.remove();
    };
  }, [pro]);

  if (!pro) return <div className="container mx-auto px-4 pt-32 text-center text-muted-foreground">Profissional não encontrado.</div>;

  return (
    <div className="container mx-auto px-4 pt-24 pb-16 md:pt-32">
      <Link to="/profissionais" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground mb-8">
        <ArrowLeft size={16} /> Voltar para Profissionais
      </Link>

      <div className="grid lg:grid-cols-3 gap-8">
        <div className="lg:col-span-1">
          <Card className="border-border sticky top-24">
            <CardContent className="p-6">
              <div className="relative w-20 h-20 mb-4">
                {pro.imageUrl ? (
                  <>
                    <img
                      src={pro.imageUrl}
                      alt={`Foto profissional - ${pro.name}`}
                      className={`w-20 h-20 rounded-2xl object-cover ${pro.name.includes('Geraldo') ? 'object-[center_15%]' : 'object-top'} border border-border`}
                      loading="lazy"
                      decoding="async"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                        const fallback = e.currentTarget.nextElementSibling as HTMLElement;
                        if (fallback) fallback.style.display = 'flex';
                      }}
                    />
                    <div style={{ display: 'none' }} className="w-20 h-20 rounded-2xl border border-border bg-primary/10 text-primary items-center justify-center font-black text-xl">
                      {pro.avatar}
                    </div>
                  </>
                ) : (
                  <div className="w-20 h-20 rounded-2xl border border-border bg-primary/10 text-primary flex items-center justify-center font-black text-xl">
                    {pro.avatar}
                  </div>
                )}
                <OnlineStatusIndicator online={pro.online} presenceState={pro.presenceState} size="lg" className="absolute -bottom-1 -right-1" />
              </div>
              <h1 className="text-xl font-display font-black text-foreground">{pro.name}</h1>
              {pro.presenceState === "em_consulta" && (
                <div className="mb-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-1.5">
                  <p className="text-xs font-bold text-amber-700 dark:text-amber-300">
                    🟡 Em consulta agora. Aguarde a luz ficar verde para chamar este médico.
                  </p>
                  {pro.dbId && <DoctorFreeAlertButton doctorDbId={pro.dbId} />}
                </div>
              )}
              <div className="flex items-center gap-2 mb-1 flex-wrap">
                <p className="text-sm text-muted-foreground">{pro.category}</p>
                {pro.directoryBadge && <DoctorVIPSeal tier={pro.directoryBadge} />}
                {pro.flags && pro.flags.map((flag, i) => (
                  <CountryFlag key={i} code={flag} />
                ))}
              </div>
              {pro.crm && (
                <p className="text-xs font-bold text-muted-foreground mb-1">
                  {(pro.councilLabel || COUNCIL_CONFIG[pro.category]?.councilLabel || "CRM")} {pro.crm}
                </p>
              )}

              {pro.hospital && <p className="text-xs text-muted-foreground mb-1">{pro.hospital}</p>}
              <div className="flex items-center gap-2 mb-4">
                 {pro.rating === null ? <span className="text-xs text-muted-foreground">Ainda sem avaliações</span> : <><Star size={14} className="text-primary fill-primary" /><span className="text-sm font-black">{pro.rating.toFixed(1)}</span><span className="text-xs text-muted-foreground">({pro.ratingCount} avaliações)</span></>}
                 <span className="text-xs text-muted-foreground">• {pro.consults === 0 ? "Novo na plataforma" : `${pro.consults} consultas`}</span>
              </div>
              <p className="text-sm text-muted-foreground leading-relaxed mb-4">{pro.bio}</p>
              <p className="text-xs font-bold text-muted-foreground mb-1">Áreas de atuação</p>
              <div className="flex flex-wrap gap-2 mb-4">
                {publicPracticeAreas(pro.tags).map((t) => (
                  <span key={t} className="px-2 py-1 rounded-full text-xs font-bold border border-border bg-card text-muted-foreground">{t}</span>
                ))}
              </div>
              <p className="text-xs text-muted-foreground mb-1">Experiência: {pro.experience}</p>
              <p className="text-2xl font-display font-black text-gradient-green mb-4">a partir de {formatBRL(DOCTOR_CARD_FROM_PRICE)} <span className="text-sm text-muted-foreground font-normal">/ serviço</span></p>
              <div className="space-y-2.5">
                <Button
                  size="lg"
                  className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-black rounded-xl gap-2 text-sm h-11 shadow-md shadow-primary/20"
                  onClick={() => navigate(`/agendamento?pro=${pro.id}`)}
                  disabled={pro.awaitingApproval}
                >
                  <Calendar className="w-4 h-4" /> {pro.awaitingApproval ? "Cadastro em análise" : "Agendar Consulta"}
                </Button>
                <WhatsAppContactButton name={pro.name} />
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="lg:col-span-2 space-y-6">
          {/* Pricing Grid */}
          <Card className="border-border">
            <CardContent className="p-6">
              <h2 className="text-lg font-display font-black text-foreground mb-4 flex items-center gap-2">💳 Serviços & Valores</h2>
              {pro.awaitingApproval ? (
                <p className="text-sm text-muted-foreground">Atendimento aguardando aprovação cadastral, documental e contratual. Ainda não há contratação disponível para esta médica.</p>
              ) : <DoctorServiceMenu doctorName={pro.name} doctorId={pro.dbId ?? undefined} premiumPrice={pro.premiumPrice} proId={pro.id} />}
              <DoctorRelatedLinks proId={pro.id} />
            </CardContent>
          </Card>

<Card className="border-border">
            <CardContent className="p-6">
              <h2 className="text-lg font-display font-black text-foreground mb-4 flex items-center gap-2">
                <Clock size={18} className="text-primary" /> Agenda Disponível (Horário de Brasília)
              </h2>
              {pro.awaitingApproval ? <p className="text-sm text-muted-foreground">Agenda indisponível enquanto o cadastro está em análise.</p> : <NextRealSlots doctorId={pro.dbId ?? null} proId={pro.id} />}
            </CardContent>
          </Card>

          <Card className="border-border">
            <CardContent className="p-6">
              <h2 className="text-lg font-display font-black text-foreground mb-4">Avaliações</h2>
              {pro.rating !== null ? (
                <div className="flex items-center gap-4">
                  <p className="text-4xl font-display font-black text-foreground">{pro.rating.toFixed(1)}</p>
                  <div>
                    <div className="flex">
                      {[1, 2, 3, 4, 5].map((s) => (
                        <Star key={s} size={16} className={s <= Math.round(pro.rating ?? 0) ? "text-primary fill-primary" : "text-muted-foreground/30"} />
                      ))}
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">
                      {pro.ratingCount} avaliações de pacientes após consultas pagas na plataforma
                    </p>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Ainda sem avaliações suficientes. A nota aparece aqui a partir de 5 avaliações de pacientes atendidos na
                  plataforma.
                </p>
              )}
            </CardContent>
          </Card>

          <p className="text-xs text-muted-foreground">
            ⚠️ Prescrição e conduta clínica dependem de avaliação individual.
          </p>
        </div>
      </div>
    </div>
  );
};

/** A vitrine só mostra médicos e outras profissões de saúde. */
const HEALTH_CATEGORIES = categories.filter((c) => !["Jardineiros & Cultivo", "Advogados"].includes(c));

const Profissionais = () => {
  const { id } = useParams();
  // ?aviso=indisponivel: chegou de um médico retirado (redirecionamento 301 do servidor).
  const aviso = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("aviso") : null;
  const navigate = useNavigate();
  const [activeCategory, setActiveCategory] = useState(categories[0]);
  const [searchQuery, setSearchQuery] = useState("");
  const [symptom, setSymptom] = useState<string | null>(null);
  const { professionals: mergedPros, realCount } = useRealProfessionals();
  const professionals = useRotatingOnline(mergedPros);

  // Geolocalização apenas para PACIENTE LOGADO que está buscando médicos (nunca ao entrar no site).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session || cancelled) return;
      const { data: profile } = await supabase
        .from("profiles")
        .select("user_type")
        .eq("id", session.user.id)
        .maybeSingle();
      if (cancelled || profile?.user_type === "doctor") return;
      const { captureUserGeolocation } = await import("@/lib/geolocation-capture");
      captureUserGeolocation(false, "patient_search").catch(() => {});
    })();
    return () => { cancelled = true; };
  }, []);



  const handleLoginRedirect = async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        navigate("/login");
        return;
      }
      
      const { data: profile } = await supabase
        .from("profiles")
        .select("user_type")
        .eq("id", session.user.id)
        .single();

      if (profile?.user_type === "doctor") {
        navigate("/consultorio");
      } else {
        navigate("/dashboard");
      }
    } catch (err) {
      console.error(err);
      navigate("/login");
    }
  };

  // Hooks SEMPRE antes de qualquer return condicional (Regras dos Hooks do React).
  const filtered = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();

    if (symptom && CONDITION_AREAS[symptom]) {
      const re = CONDITION_AREAS[symptom];
      return professionals.filter((p) =>
        p.category === "Médicos Prescritores" &&
        [...publicPracticeAreas(p.tags), ...(p.tags || [])].some((a) => re.test(a)));
    }

    if (q) {
      return professionals.filter((p) => {
        if (!HEALTH_CATEGORIES.includes(p.category)) return false;
        const nameMatch = (p.name || "").toLowerCase().includes(q);
        const crmMatch = (p.crm || "").toLowerCase().includes(q);
        const bioMatch = (p.bio || "").toLowerCase().includes(q);
        const catMatch = (p.category || "").toLowerCase().includes(q);
        const tagMatch = (p.tags || []).some((t) => t.toLowerCase().includes(q));
        return nameMatch || crmMatch || bioMatch || catMatch || tagMatch;
      });
    }

    // A ordem dos assinantes (pagamento em dia primeiro) vem de useRealProfessionals.
    return professionals.filter((p) => p.category === activeCategory);
  }, [professionals, activeCategory, searchQuery, symptom]);

  if (id) {
    return (
      <div className="min-h-dvh bg-background">
        <Navbar />
        <ProfessionalDetail id={id} professionals={professionals} />
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-background">
      <Navbar />

      <section className="pt-20 pb-12 md:pt-32 md:pb-16 hero-glow">
        <div className="container mx-auto px-4 relative z-10">
          <motion.div className="mb-6 md:mb-12" initial="hidden" animate="visible" variants={fadeUp}>
            {aviso === "indisponivel" && (
              <div role="status" className="mb-4 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm font-semibold text-amber-700 dark:text-amber-300">
                Este profissional não atende mais pela Planta y Raiz. Veja os médicos disponíveis.
              </div>
            )}
            {/* Texto aprovado pelo Dr. Edilson (03/12/2026); mesmo visual. */}
            <h1 className="text-2xl sm:text-3xl md:text-6xl font-display font-black text-foreground mb-2 md:mb-4 tracking-tight">
              Lista de <span className="text-gradient-green">médicos prescritores</span> de cannabis medicinal
            </h1>
            <p className="text-sm md:text-lg max-w-3xl font-medium leading-relaxed text-muted-foreground">
              Os médicos têm CRM conferido e cadastro aprovado pela nossa equipe. Os outros profissionais de saúde ficam em abas separadas, e cada um atende dentro da própria profissão. A consulta médica é online, de qualquer lugar do Brasil: por vídeo (R$ 150) ou por chat (R$ 100), com pagamento por Pix ou cartão. Escolha o médico, veja os horários e agende. A indicação de qualquer tratamento depende da avaliação médica individual.
            </p>
          </motion.div>


          {/* Barra de Busca de Médicos */}
          <div className="mb-6 md:mb-8 max-w-2xl">
            <div className="relative flex items-center">
              <Search className="absolute left-4 w-5 h-5 text-primary pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar por nome, registro ou área de atuação..."
                className="w-full pl-12 pr-11 py-3.5 bg-card/80 hover:bg-card focus:bg-card border border-border/80 focus:border-primary rounded-2xl text-sm md:text-base text-foreground placeholder:text-muted-foreground outline-none transition-all shadow-sm focus:ring-2 focus:ring-primary/20"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-3.5 p-1 rounded-full text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
                  title="Limpar busca"
                  aria-label="Limpar busca"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            {searchQuery.trim() && (
              <div className="flex items-center justify-between mt-2.5 px-2 text-xs text-muted-foreground">
                <span>
                  Resultados para <strong className="text-foreground font-black">"{searchQuery}"</strong>:{" "}
                  <strong className="text-primary font-black">{filtered.length}</strong> profissional(is)
                </span>
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="text-primary hover:underline font-bold"
                >
                  Limpar filtro
                </button>
              </div>
            )}
          </div>

          {/* Botões de sintoma: atalho para médicos com a área no cadastro */}
          <div className="mb-6 -mt-2 max-w-3xl">
            <p className="mb-2 text-xs font-bold text-muted-foreground">O que você procura?</p>
            <div className="flex flex-wrap gap-2">
              {SYMPTOM_CHIPS.map((c) => (
                <button
                  key={c.slug}
                  type="button"
                  onClick={() => { setSymptom(symptom === c.slug ? null : c.slug); setSearchQuery(""); }}
                  className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors ${symptom === c.slug ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card/60 text-foreground hover:border-primary/50"}`}
                  aria-pressed={symptom === c.slug}
                >
                  {c.label}
                </button>
              ))}
            </div>
            {symptom && (
              <p className="mt-2 text-xs text-muted-foreground">
                {filtered.length} médico(s) com essa área no cadastro.{" "}
                <button type="button" className="font-bold text-primary hover:underline" onClick={() => setSymptom(null)}>Ver todos</button>
              </p>
            )}
          </div>

          {/* Tabs - scroll horizontal no mobile */}

          <div className="flex gap-1.5 md:gap-2 mb-6 md:mb-10 overflow-x-auto pb-2 -mx-4 px-4 md:mx-0 md:px-0 md:flex-wrap scrollbar-hide">
            {/* Só categorias de saúde; cultivo e advogados têm espaço próprio fora da vitrine médica. */}
            {HEALTH_CATEGORIES.map((cat, i) => {
              const count = professionals.filter(p => p.category === cat).length;
              return (
                <Fragment key={cat}>
                {i === 1 && <span className="flex shrink-0 items-center whitespace-nowrap pl-3 pr-1 text-xs font-bold text-muted-foreground md:text-sm">Outros profissionais de saúde:</span>}
                <button
                  onClick={() => {
                    setActiveCategory(cat);
                    setSearchQuery("");
                  }}
                  className={`px-3 md:px-4 py-2 md:py-2.5 rounded-full text-xs md:text-sm font-black border transition-colors whitespace-nowrap flex-shrink-0 min-h-[44px] ${
                    activeCategory === cat && !searchQuery.trim()
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-card/50 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {cat} ({count})
                </button>
                </Fragment>
              );
            })}
          </div>

          {/* Cards - grid responsivo ou estado vazio */}
          {filtered.length === 0 ? (
            <div className="text-center py-16 px-4 bg-card/40 border border-border/70 rounded-3xl max-w-lg mx-auto my-8">
              <div className="w-14 h-14 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto mb-4 border border-primary/20">
                <Search className="w-7 h-7" />
              </div>
              <h3 className="text-lg font-bold text-foreground mb-1.5">Nenhum profissional encontrado</h3>
              <p className="text-sm text-muted-foreground mb-5">
                Não encontramos resultados para <strong className="text-foreground font-bold">"{searchQuery}"</strong>. Verifique o nome ou busque pelo CRM.
              </p>
              <Button
                variant="outline"
                onClick={() => setSearchQuery("")}
                className="rounded-xl border-primary text-primary hover:bg-primary/10 font-bold"
              >
                Limpar busca e ver todos
              </Button>
            </div>
          ) : (
          <motion.div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 md:gap-5" initial="hidden" animate="visible" variants={stagger} key={`${activeCategory}-${filtered.length}-${searchQuery}`}>
            {filtered.map((p) => (
              <motion.div key={p.id} variants={fadeUp}>
                  <Card
                    onClick={() => navigate(`/profissionais/${p.id}`)}
                    className="group border-border hover:border-primary/40 transition-all duration-300 hover:-translate-y-1 hover:shadow-lg hover:shadow-primary/5 cursor-pointer overflow-hidden"
                  >
                    <CardContent className="p-0">
                      {/* Header com gradiente */}
                      <div className="relative bg-gradient-to-br from-primary/5 to-primary/10 p-4 pb-3">
                        <div className="flex items-start gap-3">
                          <div className="relative flex-shrink-0">
                            {p.imageUrl ? (
                              <>
                                <img
                                  src={p.imageUrl}
                                  alt={`${p.name}`}
                                  className={`w-16 h-16 md:w-18 md:h-18 rounded-2xl object-cover ${(p.name || '').includes('Geraldo') ? 'object-[center_15%]' : (p.name || '').includes('Leonardo') ? 'object-[center_25%]' : ((p.name || '').includes('Peterson') || (p.name || '').includes('Franceane')) ? 'object-center' : 'object-top'} border-2 border-background shadow-md group-hover:scale-105 transition-transform duration-300`}
                                  loading="lazy"
                                  decoding="async"
                                  width={64}
                                  height={64}
                                  onError={(e) => {
                                    e.currentTarget.style.display = 'none';
                                    const fallback = e.currentTarget.nextElementSibling as HTMLElement;
                                    if (fallback) fallback.style.display = 'flex';
                                  }}
                                />
                                <div style={{ display: 'none' }} className="w-16 h-16 md:w-18 md:h-18 rounded-2xl border-2 border-background shadow-md bg-primary/10 text-primary items-center justify-center font-black text-lg">
                                  {p.avatar}
                                </div>
                              </>
                            ) : (
                              <div className="w-16 h-16 md:w-18 md:h-18 rounded-2xl border-2 border-background shadow-md bg-primary/10 text-primary flex items-center justify-center font-black text-lg">
                                {p.avatar}
                              </div>
                            )}
                            
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <h2 className="font-black text-foreground text-sm md:text-base">{p.name}</h2>
                              {p.directoryBadge && <DoctorVIPSeal tier={p.directoryBadge} />}
                              {p.flags && p.flags.map((flag, i) => (
                                <CountryFlag key={i} code={flag} />
                              ))}
                            </div>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              <p className="text-xs text-primary font-bold">
                                {primaryPracticeArea(p)}
                              </p>
                              <span className={`inline-flex items-center gap-1.5 text-[11px] font-extrabold tracking-wide ${p.presenceState === 'em_consulta' ? 'text-amber-400' : p.online ? 'text-green-300' : 'text-red-400'}`}>
                                <span className="relative flex items-center justify-center w-6 h-6">
                                  <span className={`absolute inset-0 rounded-full animate-ping ${p.presenceState === 'em_consulta' ? 'bg-amber-400/60' : p.online ? 'bg-green-400/60' : 'bg-red-500/50'}`} style={{ animationDuration: '1.2s' }} />
                                  <span className={`absolute w-5 h-5 rounded-full animate-pulse ${p.presenceState === 'em_consulta' ? 'bg-amber-400/40' : p.online ? 'bg-green-400/40' : 'bg-red-500/35'}`} style={{ animationDuration: '0.8s' }} />
                                  <span className={`relative w-3.5 h-3.5 rounded-full animate-pulse ${p.presenceState === 'em_consulta' ? 'bg-amber-400 shadow-[0_0_8px_2px_rgba(251,191,36,0.9)]' : p.online ? 'bg-green-400 shadow-[0_0_8px_2px_rgba(74,222,128,0.9),0_0_20px_6px_rgba(74,222,128,0.5),0_0_30px_10px_rgba(74,222,128,0.25)]' : 'bg-red-500 shadow-[0_0_8px_2px_rgba(239,68,68,0.9),0_0_20px_6px_rgba(239,68,68,0.5),0_0_30px_10px_rgba(239,68,68,0.25)]'}`} style={{ animationDuration: '0.8s' }} />
                                </span>
                                {p.presenceState === 'em_consulta' ? 'Em consulta' : p.online ? 'Online' : 'Offline'}
                              </span>
                            </div>
                            {p.crm && (
                              <p className="text-[11px] font-bold text-muted-foreground mt-0.5">
                                {(p.councilLabel || COUNCIL_CONFIG[p.category]?.councilLabel || "CRM")} {p.crm}
                              </p>
                            )}

                            <div className="flex items-center gap-1 mt-1">
                               {p.rating === null ? <span className="text-[10px] text-muted-foreground">Ainda sem avaliações</span> : <><Star size={12} className="text-primary fill-primary" /><span className="text-xs font-black text-foreground">{p.rating.toFixed(1)}</span><span className="text-[10px] text-muted-foreground">({p.ratingCount})</span></>}
                               <span className="text-[10px] text-muted-foreground">• {p.consults === 0 ? "Novo na plataforma" : `${p.consults} consultas`}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 mt-4 bg-primary/10 rounded-xl border border-primary/20 p-4 sm:p-5 shadow-sm w-full">
                          <ShieldCheck size={30} className="text-primary shrink-0" />
                          <span className="text-[11px] sm:text-xs leading-snug text-primary font-bold tracking-tight">
                            Perfil 100% Verificado Por IA independente banco de dados do {p.councilLabel?.startsWith("Col Med") || (p.flags && p.flags.includes("🇧🇴") && !p.flags.includes("🇧🇷")) ? "Colegio Médico da Bolívia" : p.councilLabel === "CRO" || p.category === "Dentista Prescritor" ? "CFO (Conselho Federal de Odontologia)" : p.councilLabel === "CRMV" || p.category === "Médico Veterinário Prescritor" ? "CFMV (Conselho Federal de Medicina Veterinária)" : p.councilLabel === "CRP" || p.category === "Psicologia & Terapias" ? "CFP (Conselho Federal de Psicologia)" : p.councilLabel === "CRN" || p.category === "Nutricionistas" ? "CFN (Conselho Federal de Nutricionistas)" : p.councilLabel === "CREFITO" || p.category === "Fisioterapeutas" ? "COFFITO (Conselho Federal de Fisioterapia e Terapia Ocupacional)" : p.councilLabel === "CRBM" || p.category === "Biomédicos" ? "CFBM (Conselho Federal de Biomedicina)" : "CFM (Conselho Federal de Medicina)"} proteção 360-24 x 7 contra fraudes e falsificação de identidade
                          </span>
                        </div>
                      </div>

                      {/* Body */}
                      <div className="px-4 py-3">
                        <p className="text-xs md:text-sm text-muted-foreground leading-relaxed line-clamp-2 mb-3">{p.bio}</p>
                        <p className="text-[10px] font-bold text-muted-foreground mb-1">Áreas de atuação</p>
                        <div className="flex flex-wrap gap-1 mb-2">
                          {publicPracticeAreas(p.tags).slice(0, 3).map((t) => (
                            <span key={t} className="px-2 py-0.5 rounded-full text-[10px] font-bold border border-border bg-card text-muted-foreground">{t}</span>
                          ))}
                        </div>
                        <ServiceTagsRow premiumPrice={p.premiumPrice} />

                        {/* Footer do card */}
                        <div className="flex items-center justify-between pt-2 border-t border-border/50">
                          <span className="text-lg font-display font-black text-gradient-green">a partir de {formatBRL(DOCTOR_CARD_FROM_PRICE)}</span>
                          <span className="text-[10px] text-primary font-bold flex items-center gap-1 group-hover:gap-2 transition-all">
                            Ver perfil <ArrowRight size={12} />
                          </span>
                        </div>

                        <Button
                          disabled={p.awaitingApproval}
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate(`/agendamento?pro=${p.id}`);
                          }}
                          className="mt-3 w-full bg-green-600 hover:bg-green-700 text-white font-black rounded-xl gap-2 text-sm h-10 shadow-md shadow-green-600/20"
                        >
                          <Calendar size={14} /> {p.awaitingApproval ? "Cadastro em análise" : "Agendar Consulta"}
                        </Button>
                        {/* Contato com a Enfª Brisa via WhatsApp (separado) */}
                        <Button
                          variant="outline"
                          onClick={(e) => {
                            e.stopPropagation();
                            window.open(`https://wa.me/${BRISA_WHATSAPP}?text=${encodeURIComponent(`Olá Enfermeira Brisa, meu nome é ___, gostaria de informações sobre atendimento com ${p.name}`)}`, "_blank", "noopener,noreferrer");
                          }}
                          className="mt-2 w-full font-bold rounded-xl gap-2 text-xs h-9"
                        >
                          <Phone size={13} /> Falar com a Enfª Brisa (WhatsApp)
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
              </motion.div>
            ))}
          </motion.div>
          )}

          {/* Mapa: médicos próximos a você */}
          <div className="mt-8 mb-6 md:mb-10">
            <DoctorsNearMeMap />
          </div>

          <p className="text-xs text-muted-foreground text-center mt-6 md:mt-8 max-w-2xl mx-auto leading-relaxed">
            Profissionais devidamente habilitados e inscritos em seus respectivos conselhos de classe (CFM, CRO, CRMV, CFP, CFN, COFFITO e CFBM). A prescrição médica e a conduta clínica dependem exclusivamente de avaliação individualizada em consulta.
          </p>
        </div>
      </section>

      {/* CTA */}
      <section className="py-16 md:py-28 relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-purple pointer-events-none opacity-20" />
        <div className="container mx-auto px-4 text-center relative z-10">
          <h2 className="text-2xl md:text-5xl font-display font-black text-foreground mb-4 md:mb-6 tracking-tight">É Profissional de Saúde?</h2>
          <p className="text-base md:text-lg text-muted-foreground mb-6 md:mb-8 max-w-xl mx-auto font-medium">Cadastre-se e atenda pacientes de todo o Brasil com preços populares</p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <Button size="lg" className="font-black bg-secondary text-secondary-foreground rounded-2xl h-12 md:h-14 px-6 md:px-8 text-sm md:text-base w-full sm:w-auto" asChild>
              <Link to="/cadastro-profissional">
                Cadastrar como Profissional <ArrowRight size={20} className="ml-2" />
              </Link>
            </Button>
            <Button size="lg" variant="outline" className="font-black border-2 border-secondary/50 text-secondary-foreground hover:bg-secondary/10 rounded-2xl h-12 md:h-14 px-6 md:px-8 text-sm md:text-base w-full sm:w-auto" onClick={handleLoginRedirect}>
              Já sou Profissional (Acessar)
            </Button>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
};

export default Profissionais;

function NextRealSlots({ doctorId, proId }: { doctorId: string | null; proId: string }) {
  const [slots, setSlots] = useState<{ slot_date: string; time_slot: string }[] | null>(null);
  useEffect(() => {
    if (!doctorId) { setSlots([]); return; }
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const nowHm = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    supabase.from("doctor_availability").select("slot_date, time_slot").eq("doctor_id", doctorId)
      .eq("status", "available").gte("slot_date", today).order("slot_date").order("time_slot").limit(40)
      .then(({ data }) => setSlots((data || []).filter((s) => !(s.slot_date === today && s.time_slot <= nowHm)).slice(0, 8)));
  }, [doctorId]);
  if (slots === null) return <p className="text-sm text-muted-foreground">Carregando agenda…</p>;
  if (slots.length === 0) return <p className="text-sm text-muted-foreground">Este médico ainda não abriu horários na agenda. Fale com a Enf. Brisa pelo WhatsApp.</p>;
  return (
    <>
      <p className="text-sm text-muted-foreground mb-3">Próximos horários livres (Horário de Brasília)</p>
      <div className="flex flex-wrap gap-2">
        {slots.map((s) => (
          <Button key={s.slot_date + s.time_slot} variant="outline" size="sm" className="border-border hover:border-primary/50 hover:bg-primary/10 text-sm rounded-xl" asChild>
            <Link to={`/agendamento?pro=${proId}`}>{s.slot_date.slice(8, 10)}/{s.slot_date.slice(5, 7)} · {s.time_slot}</Link>
          </Button>
        ))}
      </div>
    </>
  );
}
