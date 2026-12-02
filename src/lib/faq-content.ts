// Perguntas frequentes (página /perguntas-frequentes e dados estruturados FAQPage).
// Respostas tiradas do próprio site: preços de src/lib/pricing.ts, planos de
// supabase/functions/_shared/doctor-plans.ts, identidade de src/lib/edilson-on.ts.
// Regras: sem promessa de cura, sem "garantido", sem "taxa zero" (CFM/Anvisa/AGENTS.md).
import { SERVICES } from "@/lib/pricing";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 0 });

export const DOCTOR_PREMIUM_PRICE = 99;

export type FaqItem = { q: string; a: string };
export type FaqGroup = { category: string; questions: FaqItem[] };

export const FAQ_GROUPS: FaqGroup[] = [
  {
    category: "Preços",
    questions: [
      {
        q: "Quanto custa o atendimento na Planta y Raiz?",
        a: `A Orientação Técnica custa ${brl(SERVICES.orientacao_tecnica.price)}. A consulta médica por chat custa ${brl(SERVICES.consulta_chat.price)}, por vídeo ${brl(SERVICES.consulta_video.price)} e o retorno ${brl(SERVICES.retorno_consulta.price)}. O pagamento é feito por Pix ou cartão, pelo Mercado Pago.`,
      },
      {
        q: "Como sei que o meu pagamento foi confirmado?",
        a: "A confirmação é automática, enviada pelo Mercado Pago ao nosso sistema. O atendimento só é liberado depois dessa confirmação; comprovantes enviados por mensagem não liberam o acesso.",
      },
    ],
  },
  {
    category: "Como funciona",
    questions: [
      {
        q: "O que é a Orientação Técnica?",
        a: "É a Orientação Técnica com a Enfª Brisa, assistente virtual, com supervisão técnica da Dra. Suelen Naves Rodrigues (CRM 49354/PR). Ela organiza as suas informações e explica os próximos passos. A Orientação é apenas o início do cuidado e não substitui a consulta médica.",
      },
      {
        q: "Como funciona a consulta médica online?",
        a: "Você escolhe um médico da vitrine, paga a consulta e é atendido por chat ou vídeo, conforme a modalidade escolhida. A indicação de qualquer tratamento depende de avaliação médica individual.",
      },
      {
        q: "A plataforma atende emergências?",
        a: "Não. Em caso de emergência, ligue 192 (SAMU) ou procure o pronto-socorro mais próximo.",
      },
    ],
  },
  {
    category: "Receita e Anvisa",
    questions: [
      {
        q: "Vou sair da consulta com uma receita?",
        a: "Não há garantia de receita. A prescrição é uma decisão do médico, tomada somente depois da avaliação individual e apenas quando houver indicação clínica. Quando emitida, a receita é digital, com assinatura eletrônica no padrão ICP-Brasil.",
      },
      {
        q: "Qual é o papel da Anvisa no uso de cannabis medicinal?",
        a: "No Brasil, produtos de cannabis para uso medicinal exigem prescrição médica. Eles podem ser comprados em farmácias, no caso de produtos regularizados pela Anvisa (RDC 327/2019), ou importados com autorização da Anvisa (RDC 660/2022). O médico orienta qual caminho se aplica a cada caso.",
      },
    ],
  },
  {
    category: "Para médicos",
    questions: [
      {
        q: "Como o médico se cadastra na plataforma?",
        a: "O cadastro é gratuito, na página Cadastro Profissional. O médico envia os documentos (registro no conselho e identificação), que passam por verificação manual antes de o perfil aparecer na vitrine. Em todos os planos, a plataforma retém 7% de cada consulta.",
      },
      {
        q: `O que inclui o plano VIP (Premium) de ${brl(DOCTOR_PREMIUM_PRICE)} por mês?`,
        a: `O plano Premium custa ${brl(DOCTOR_PREMIUM_PRICE)} por mês e é opcional. Ele dá prioridade na fila de atendimento e limites maiores das ferramentas de IA para médicos (Copiloto e Escriba). A taxa de 7% por consulta continua valendo, e pagar o plano não aprova o cadastro: a verificação do CRM é sempre manual.`,
      },
    ],
  },
];

/** Dados estruturados schema.org FAQPage para a página /perguntas-frequentes. */
export function faqPageJsonLd(url = "https://plantayraiz.com.br/perguntas-frequentes") {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "@id": `${url}#faq`,
    url,
    inLanguage: "pt-BR",
    mainEntity: FAQ_GROUPS.flatMap((g) =>
      g.questions.map((item) => ({
        "@type": "Question",
        name: item.q,
        acceptedAnswer: { "@type": "Answer", text: item.a },
      })),
    ),
  };
}
