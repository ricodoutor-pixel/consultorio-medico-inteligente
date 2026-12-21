import { Leaf, Instagram, MessageCircle, Lock, ShieldCheck, Download, Youtube, Linkedin, Heart } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { hasPublishedEducationPartners } from "@/lib/education-partners";
import { usePWAInstall } from "@/hooks/usePWAInstall";
import { AnvisaBadge } from "@/components/AnvisaBadge";
import { EmergencyWebChat } from "@/components/EmergencyWebChat";
import { EdilsonOnNotice } from "@/components/EdilsonOnNotice";

export const Footer = () => {
  const { canInstall, isInstalled, promptInstall } = usePWAInstall();
  // Link da educação continuada só aparece quando houver ao menos um curso publicado.
  const [showEducation, setShowEducation] = useState(false);
  useEffect(() => {
    let active = true;
    hasPublishedEducationPartners().then((has) => { if (active) setShowEducation(has); });
    return () => { active = false; };
  }, []);

  return (
    <footer className="border-t border-border/40 bg-background" role="contentinfo" aria-label="Rodapé do site">
      <div className="container mx-auto px-4 sm:px-6 py-10 md:py-14">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 lg:gap-10">

          {/* Institucional */}
          <div className="space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
                <Leaf size={16} className="text-primary" />
              </div>
              <span className="font-display font-semibold text-foreground text-sm tracking-tight">Planta y Raiz</span>
            </div>
            <p className="text-muted-foreground text-xs leading-relaxed max-w-[240px]">
              Software em nuvem para médicos, com independência clínica e acolhimento em saúde digital.
            </p>
            <div className="flex items-center gap-3 pt-1 flex-wrap">
              <a href="https://www.instagram.com/plantayraizltda/" target="_blank" rel="noopener noreferrer" className="w-8 h-8 rounded-full border border-border/60 flex items-center justify-center text-muted-foreground hover:text-primary hover:border-primary/40 transition-all duration-200" aria-label="Instagram">
                <Instagram size={14} />
              </a>
              <a href="https://www.linkedin.com/company/plantayraiz/" target="_blank" rel="noopener noreferrer" className="w-8 h-8 rounded-full border border-border/60 flex items-center justify-center text-muted-foreground hover:text-primary hover:border-primary/40 transition-all duration-200" aria-label="LinkedIn — Planta y Raiz">
                <Linkedin size={14} />
              </a>
              <a href="https://www.facebook.com/profile.php?id=61572129577082" target="_blank" rel="noopener noreferrer" className="w-8 h-8 rounded-full border border-border/60 flex items-center justify-center text-muted-foreground hover:text-primary hover:border-primary/40 transition-all duration-200" aria-label="Facebook">
                <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>
              </a>
              <a href="https://wa.me/5511991363154" target="_blank" rel="noopener noreferrer" className="w-8 h-8 rounded-full border border-border/60 flex items-center justify-center text-muted-foreground hover:text-primary hover:border-primary/40 transition-all duration-200" aria-label="WhatsApp">
                <MessageCircle size={14} />
              </a>
              <a href="https://www.youtube.com/channel/UC_Azx7mmS0_edjCxv4MXQ1Q" target="_blank" rel="noopener noreferrer" className="w-8 h-8 rounded-full border border-border/60 flex items-center justify-center text-muted-foreground hover:text-primary hover:border-primary/40 transition-all duration-200" aria-label="Canal no YouTube — Planta y Raiz">
                <Youtube size={14} />
              </a>
              <a href="https://www.tiktok.com/@plantayraizoficial" target="_blank" rel="noopener noreferrer" className="w-8 h-8 rounded-full border border-border/60 flex items-center justify-center text-muted-foreground hover:text-primary hover:border-primary/40 transition-all duration-200" aria-label="TikTok — Planta y Raiz">
                <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5.8 20.1a6.34 6.34 0 0 0 10.86-4.43V8.66a8.16 8.16 0 0 0 4.77 1.52V6.73a4.85 4.85 0 0 1-1.84-.04z"/></svg>
              </a>
              <a href="https://x.com/PlantayRaiz2030" target="_blank" rel="noopener noreferrer" className="w-8 h-8 rounded-full border border-border/60 flex items-center justify-center text-muted-foreground hover:text-primary hover:border-primary/40 transition-all duration-200" aria-label="X (Twitter) — Planta y Raiz">
                <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>
              </a>
              <a href="https://www.google.com/maps?cid=6992939646316051226" target="_blank" rel="noopener noreferrer" className="w-8 h-8 rounded-full border border-border/60 flex items-center justify-center text-muted-foreground hover:text-primary hover:border-primary/40 transition-all duration-200" aria-label="Google — Perfil da Empresa Planta y Raiz">
                <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path d="M21.35 11.1h-9.17v2.98h5.24c-.23 1.4-1.64 4.1-5.24 4.1-3.15 0-5.72-2.61-5.72-5.83s2.57-5.83 5.72-5.83c1.79 0 2.99.76 3.68 1.42l2.5-2.41C16.76 4.03 14.66 3 12.18 3 7.1 3 3 7.1 3 12.18s4.1 9.18 9.18 9.18c5.3 0 8.81-3.72 8.81-8.97 0-.6-.07-1.06-.15-1.29z"/></svg>
              </a>
            </div>
          </div>

          {/* Jurídica & Propriedade Intelectual */}
          <div className="space-y-3">
            <h4 className="text-xs font-semibold text-foreground uppercase tracking-wider">Jurídico & Propriedade Intelectual</h4>
            <ul className="space-y-2 text-xs">
              <li><Link to="/termos" className="text-muted-foreground hover:text-primary transition-colors">Termos de Uso</Link></li>
              <li><Link to="/privacidade" className="text-muted-foreground hover:text-primary transition-colors">Política de Privacidade</Link></li>
              <li><Link to="/reembolso" className="text-muted-foreground hover:text-primary transition-colors">Política de Reembolso</Link></li>
              <li><Link to="/presencial" className="text-muted-foreground hover:text-primary transition-colors">Atendimento presencial</Link></li>
              <li><Link to="/presencial/1cor-umcor-barueri-alphaville" className="text-muted-foreground hover:text-primary transition-colors">Clínica 1Cor (UMCOR) em Barueri</Link></li>
              <li><Link to="/presencial/barueri/reabilitacao-cardiaca" className="text-muted-foreground hover:text-primary transition-colors">Vida depois da cirurgia cardíaca</Link></li>
              {showEducation && (
                <li><Link to="/educacao-continuada" className="text-muted-foreground hover:text-primary transition-colors">Educação continuada para médicos</Link></li>
              )}
            </ul>
            <div className="pt-2 text-[10px] text-muted-foreground/70 leading-relaxed space-y-1">
              <p>Razão Social: 30.740.319 EDILSON BEZERRA DA SILVA</p>
              <p>CNPJ: 30.740.319/0001-14</p>
              <p>Nome fantasia: Planta y Raiz</p>
              <p>Plataforma de telemedicina e intermediação digital em saúde.</p>
              <div className="pt-1.5 border-t border-border/40 space-y-0.5 text-foreground/80 font-medium">
                <p>• <strong>Software no INPI:</strong> Proc. nº 512026007103-8 (Lei nº 9.609/1998 — Proteção de Código-Fonte e IA)</p>
                <p>• <strong>Marca Registrada:</strong> PLANTA Y RAÍZ — Proc. INPI nº 944933084 (Classe NCL 44 - Serviços Médicos e Telemedicina)</p>
              </div>
            </div>
          </div>

          {/* Médica / Compliance */}
          <div className="space-y-3">
            <h4 className="text-xs font-semibold text-foreground uppercase tracking-wider">Compliance Médico</h4>
            <div className="text-[10px] text-muted-foreground/70 leading-relaxed space-y-1">
              <p className="text-xs text-muted-foreground">Supervisora Técnica: Dra. Suelen Naves Rodrigues (CRM 49354/PR)</p>
            </div>
            <p className="text-[10px] text-muted-foreground/60 leading-relaxed pt-1 max-w-[260px]">
              O conteúdo deste site é informativo. A prescrição de terapias canabinoides depende de avaliação médica individual do profissional prescritor cadastrado.
            </p>
          </div>

          {/* Selos de Segurança & Conformidade */}
          <div className="space-y-3">
            <h4 className="text-xs font-semibold text-foreground uppercase tracking-wider">Segurança & Conformidade</h4>
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 text-muted-foreground/80">
                <ShieldCheck size={14} className="text-emerald-400 shrink-0" />
                <span className="text-[10px] font-medium">Prontuário com Integridade Criptográfica (SHA-512)</span>
              </div>
              <div className="flex items-center gap-2 text-muted-foreground/70">
                <ShieldCheck size={14} className="text-primary/70 shrink-0" />
                <span className="text-[10px]">Pagamento Seguro via Mercado Pago</span>
              </div>
              <div className="flex items-center gap-2 text-muted-foreground/70">
                <Lock size={14} className="text-primary/70 shrink-0" />
                <span className="text-[10px]">Site Protegido (SSL 256-bit)</span>
              </div>
              <div className="pt-1">
                <AnvisaBadge registration="RDC 660/2022" />
              </div>
              <Link
                to="/produtos-anvisa"
                className="block text-[10px] text-muted-foreground/70 hover:text-primary transition-colors"
              >
                Produtos & Conformidade ANVISA →
              </Link>
            </div>
            <div className="pt-2">
              <EmergencyWebChat />
            </div>
          </div>
        </div>

        {/* Banner de Transparência e Políticas de Saúde (Google Ads & CFM) */}
        <div className="border border-primary/20 bg-primary/5 rounded-2xl p-4 sm:p-5 mt-8 text-center">
          <p className="text-xs sm:text-sm font-bold text-foreground">
            Telemedicina com médicos habilitados. A prescrição depende de avaliação individual.
          </p>
          <p className="text-[11px] text-muted-foreground mt-1.5 max-w-2xl mx-auto leading-relaxed">
            A Planta y Raiz é uma plataforma de tecnologia: fornece software como serviço (SaaS) para médicos e intermediação em saúde digital; não é uma clínica médica. A plataforma <strong>NÃO vende produtos, NÃO fabrica e NÃO entrega medicamentos</strong>. O médico contrata a ferramenta tecnológica, preserva sua independência clínica e responde individualmente por toda prescrição, observando as normas aplicáveis.
          </p>
          <p className="text-[11px] text-muted-foreground mt-1.5 max-w-2xl mx-auto leading-relaxed">
            <strong>Como o valor é dividido:</strong> na telemedicina, 93% para o médico e 7% para a plataforma. Na consulta presencial, 60% para o médico, 20% para a clínica e 20% para a Planta y Raíz.
          </p>
        </div>

        {/* Disclaimer Legal — Intermediação Tecnológica */}
        <div className="border-t border-border/30 mt-6 pt-5 space-y-3">
          <EdilsonOnNotice />
          <div className="rounded-lg border border-border/50 bg-muted/20 p-4">
            <p className="text-[11px] leading-relaxed text-muted-foreground/80">
              <strong className="text-foreground">Transparência Legal — SaaS e Intermediação Tecnológica:</strong>{" "}
              A Planta y Raiz oferece infraestrutura de software em nuvem para prontuário eletrônico, agendamento e consultas por vídeo e chat, além de intermediação em saúde digital.
              A <strong>30.740.319 EDILSON BEZERRA DA SILVA</strong> (CNPJ: 30.740.319/0001-14),
              operando sob o nome fantasia <strong>Planta y Raiz</strong>, não realiza venda direta nem detém posse de medicamentos.
              Toda a responsabilidade técnica pelo ato médico é do profissional prescritor habilitado
              (supervisão técnica médica: Dra. Suelen Naves Rodrigues — CRM 49354/PR).
              A aquisição de fitocanabinoides ou produtos derivados, quando prescritos pelo médico assistente,
              ocorre de forma independente por meio de farmácias credenciadas ou processos de importação individual regulamentados pela ANVISA (RDC 660/2022).
            </p>
          </div>
        </div>

        {/* Bottom bar — heart admin à esquerda, evita sobreposição com FAB Brisa e MobileBottomNav */}
        <div className="border-t border-border/30 mt-8 pt-5 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] sm:pb-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-[10px] text-muted-foreground/50">
          <div className="flex items-center gap-3 order-2 sm:order-1">
            {/* Porta oculta de administração — clicar no coração leva ao /admin (proteção de role aplicada na rota) */}
            <Link
              to="/admin"
              className="opacity-30 hover:opacity-100 hover:text-primary transition-all shrink-0"
              aria-label="Acesso administrativo"
              title="Feito com ❤️"
            >
              <Heart size={12} className="inline-block" fill="currentColor" />
            </Link>
            <span className="opacity-70">© {new Date().getFullYear()} 30.740.319 EDILSON BEZERRA DA SILVA - CNPJ: 30.740.319/0001-14. Todos os direitos reservados.</span>
          </div>
          <div className="flex items-center gap-3 order-1 sm:order-2 flex-wrap justify-center">
            {canInstall && !isInstalled && (
              <>
                <button
                  onClick={() => promptInstall()}
                  className="flex items-center gap-1 hover:text-primary transition-colors"
                >
                  <Download size={10} />
                  Instalar App
                </button>
                <span>·</span>
              </>
            )}
            <Link to="/confianca" className="hover:text-primary transition-colors">Central de Confiança</Link>
            <span>·</span>
            <Link to="/legal" className="hover:text-primary transition-colors">Conformidade</Link>
            <span>·</span>
            <Link to="/afiliados" className="hover:text-primary transition-colors">Afiliados</Link>
            <span>·</span>
            <Link to="/perguntas-frequentes" className="hover:text-primary transition-colors">Perguntas frequentes</Link>
            <span>·</span>
            <Link to="/consulta-cannabis-medicinal-online" className="hover:text-primary transition-colors">Consulta online</Link>
            <span>·</span>
            <Link to="/receita-cannabis-medicinal" className="hover:text-primary transition-colors">Receita: como funciona</Link>
            <span>·</span>
            <Link to="/medico-cadastro-gratis" className="hover:text-primary transition-colors">Médico: cadastro grátis</Link>
            <span>·</span>
            <Link to="/farmacias-parceiras" className="hover:text-primary transition-colors">Sou farmácia</Link>
            <span>·</span>
            <Link to="/profissionais" className="hover:text-primary transition-colors">Lista de médicos prescritores</Link>
            <span>·</span>
            <Link to="/medicos-canabidiol" className="hover:text-primary transition-colors">Médicos por cidade</Link>
          </div>
        </div>
      </div>
    </footer>
  );
};
