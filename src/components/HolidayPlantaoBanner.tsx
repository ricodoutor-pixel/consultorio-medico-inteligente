import React from "react";
import { Star, ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";

export const HolidayPlantaoBanner: React.FC = () => {
  // Frases alternadas nas repetições da faixa (1, 2, 1, 2 mantém a emenda da animação).
  const bannerTexts = [
    "PLANO DE EXPANSÃO NACIONAL ⭐ APROVEITE O CADASTRO GRATUITO PARA MÉDICOS E PROFISSIONAIS DE SAÚDE! CONHEÇA NOSSA PLATAFORMA COMPARTILHANDO SEU LINK COM OS PACIENTES DAS SUAS REDES SOCIAIS E TESTE NOSSA PRESTAÇÃO DE SERVIÇOS.",
    "ASSINANTE VIP ⭐ AJUDE-NOS A LEVAR ESTA SOLUÇÃO TECNOLÓGICA A MAIS PESSOAS! QUER IR ALÉM DO CADASTRO GRATUITO? SEJA ASSINANTE VIP POR APENAS R$ 99/MÊS E ATENDA MAIS E MELHOR, COM UM PACOTE DE FERRAMENTAS E PRIVILÉGIOS EXCLUSIVOS PARA VOCÊ!",
  ];

  return (
    <div className="w-full bg-gradient-to-r from-red-950 via-neutral-900 to-amber-950 border-y border-red-500/50 py-2 relative z-30 shadow-lg overflow-hidden">
      <style>{`
        @keyframes pyrMarquee {
          0% { transform: translateX(0%); }
          100% { transform: translateX(-50%); }
        }
        .animate-pyr-marquee {
          display: inline-flex;
          white-space: nowrap;
          animation: pyrMarquee 44s linear infinite;
        }
        .animate-pyr-marquee:hover {
          animation-play-state: paused;
        }
      `}</style>
      <div className="container mx-auto flex items-center justify-between gap-3 px-3">
        <div className="flex-1 overflow-hidden relative">
          <div className="animate-pyr-marquee text-xs md:text-sm font-black tracking-wide text-amber-200">
            {[0, 1, 2, 3].map((idx) => (
              <React.Fragment key={idx}>
                <span className="inline-flex items-center gap-2 mx-6">
                  <Star className="w-4 h-4 text-amber-400 fill-amber-400 shrink-0" />
                  {bannerTexts[idx % bannerTexts.length]}
                </span>
                <span className="text-amber-400/60 font-bold mx-2">★★★</span>
              </React.Fragment>
            ))}
          </div>
        </div>

        <div className="shrink-0 z-10 pl-2">
          <Link
            to="/orientacao-tecnica"
            className="inline-flex items-center gap-1 font-bold text-white bg-red-600 hover:bg-red-500 px-3 py-1 rounded-full text-xs shadow-md hover:shadow-lg transition-all transform hover:scale-105"
          >
            Orientação Técnica <ArrowRight className="w-3 h-3" />
          </Link>
        </div>
      </div>
    </div>
  );
};

export default HolidayPlantaoBanner;
