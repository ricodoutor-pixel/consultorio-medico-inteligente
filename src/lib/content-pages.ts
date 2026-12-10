// Páginas de conteúdo aprovadas pelo Dr. Edilson em 02/12/2026 (texto conferido para CFM e Anvisa).
// Regras: sem promessa de cura, sem "garantido", sem antes/depois e sem depoimentos;
// a Orientação Técnica nunca é chamada de consulta. Preços vêm da tabela oficial (src/lib/pricing.ts).
// Trechos entre **asteriscos** aparecem em negrito.
import { SERVICES } from "@/lib/pricing";
import { DOCTOR_PREMIUM_PRICE } from "@/lib/faq-content";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 0 });
const CHAT = brl(SERVICES.consulta_chat.price);
const VIDEO = brl(SERVICES.consulta_video.price);
const RETORNO = brl(SERVICES.retorno_consulta.price);
const OT = brl(SERVICES.orientacao_tecnica.price);

export type ContentBlock =
  | { kind: "h2"; text: string }
  | { kind: "p"; text: string }
  | { kind: "ol" | "ul"; items: string[] };

export interface ContentPage {
  path: string;
  h1: string;
  blocks: ContentBlock[];
  actions: { label: string; to: string }[];
}

export const CONTENT_PAGES: ContentPage[] = [
  {
    path: "/consulta-cannabis-medicinal-online",
    h1: "Consulta de cannabis medicinal online",
    blocks: [
      { kind: "p", text: "A Planta y Raiz conecta você a médicos com registro ativo no conselho, para consultas online por chat ou por vídeo, de qualquer lugar do Brasil." },
      { kind: "h2", text: "Como funciona" },
      {
        kind: "ol",
        items: [
          "**Escolha o médico** na vitrine. Os perfis só aparecem depois da verificação manual do registro profissional.",
          `**Escolha a modalidade:** consulta por chat (${CHAT}) ou por vídeo (${VIDEO}). O retorno custa ${RETORNO}.`,
          "**Pague por Pix ou cartão**, pelo Mercado Pago. O atendimento é liberado assim que o pagamento é confirmado.",
          "**Seja atendido.** O médico avalia seu histórico, seus sintomas e os tratamentos que você já fez.",
        ],
      },
      { kind: "p", text: `**Antes da consulta, se preferir:** a Orientação Técnica (${OT}), com a Enfª Brisa, assistente virtual, sob supervisão técnica da Dra. Suelen Naves Rodrigues (CRM 49354/PR), ajuda a organizar suas informações. Ela é apenas o início do cuidado e não substitui a consulta.` },
      { kind: "h2", text: "O que esperar" },
      { kind: "p", text: "A indicação de qualquer tratamento, inclusive com cannabis medicinal, depende de avaliação médica individual. O médico pode indicar, não indicar ou sugerir outras opções. Quando há prescrição, a receita é digital, com assinatura eletrônica no padrão ICP-Brasil." },
      { kind: "p", text: "**Importante:** a consulta online não serve para emergências. Em caso de emergência, ligue 192 (SAMU)." },
    ],
    actions: [
      { label: "Ver médicos disponíveis", to: "/profissionais" },
      { label: "Começar pela Orientação Técnica", to: "/orientacao-tecnica" },
    ],
  },
  {
    path: "/receita-cannabis-medicinal",
    h1: "Receita de cannabis medicinal: como funciona",
    blocks: [
      { kind: "p", text: "No Brasil, produtos de cannabis para uso medicinal só podem ser usados com prescrição médica. Veja como funciona o caminho, passo a passo." },
      { kind: "h2", text: "1. Quem pode prescrever" },
      { kind: "p", text: "Médicos com registro ativo no Conselho Regional de Medicina. Na Planta y Raiz, todos os perfis passam por verificação manual do registro antes de atender." },
      { kind: "h2", text: "2. A avaliação vem antes de tudo" },
      { kind: "p", text: "A prescrição é uma decisão do médico, tomada depois de avaliar seu histórico, seus sintomas e os tratamentos anteriores, e apenas quando houver indicação clínica. Por isso, **nenhuma consulta garante uma receita**." },
      { kind: "h2", text: "3. Os caminhos regulados pela Anvisa" },
      {
        kind: "ul",
        items: [
          "**Farmácias:** produtos regularizados pela Anvisa (RDC 327/2019), vendidos com receita.",
          "**Importação:** com autorização da Anvisa (RDC 660/2022), pedida pelo próprio paciente com a receita médica.",
        ],
      },
      { kind: "p", text: "O médico explica qual caminho se aplica ao seu caso." },
      { kind: "h2", text: "4. A receita digital" },
      { kind: "p", text: "Quando emitida, a receita é digital, com assinatura eletrônica no padrão ICP-Brasil, e fica disponível para download na sua conta." },
      { kind: "p", text: `**Para começar:** consulta por chat (${CHAT}) ou por vídeo (${VIDEO}). Se quiser organizar suas informações antes, há a Orientação Técnica (${OT}), que é apenas o início do cuidado e não substitui a consulta.` },
    ],
    actions: [
      { label: "Ver médicos disponíveis", to: "/profissionais" },
      { label: "Perguntas frequentes", to: "/perguntas-frequentes" },
    ],
  },
  {
    path: "/medico-cadastro-gratis",
    h1: "Médico: cadastre-se grátis e atenda pela plataforma",
    blocks: [
      { kind: "p", text: "A Planta y Raiz oferece a estrutura para você atender pacientes online por chat ou vídeo, com foco em cannabis medicinal." },
      { kind: "h2", text: "O que você recebe no plano gratuito" },
      {
        kind: "ul",
        items: [
          "Perfil na vitrine de médicos, depois da verificação manual do seu registro.",
          "Consultório online: chat e vídeo com o paciente, prontuário e emissão de documentos (receita, atestado, pedido de exames) com assinatura digital ICP-Brasil.",
          "Pagamento processado pela plataforma: o paciente paga pelo Mercado Pago antes do atendimento.",
        ],
      },
      { kind: "h2", text: "Quanto custa" },
      {
        kind: "ul",
        items: [
          "O cadastro é **gratuito**.",
          "A plataforma retém **7% de cada consulta**, em todos os planos.",
          `**Planos opcionais**, a partir de ${brl(DOCTOR_PREMIUM_PRICE)}/mês (Premium), dão prioridade na fila de atendimento e limites maiores das ferramentas de IA para médicos (Copiloto e Escriba). Pagar um plano não aprova o cadastro.`,
        ],
      },
      { kind: "h2", text: "Como se cadastrar" },
      {
        kind: "ol",
        items: [
          "Preencha o Cadastro Profissional e envie seu registro no conselho e um documento de identificação.",
          "Nossa equipe verifica os documentos manualmente.",
          "Com o cadastro aprovado, seu perfil aparece na vitrine e você define sua agenda.",
        ],
      },
      { kind: "p", text: "O número de atendimentos depende da procura dos pacientes e da sua disponibilidade; a plataforma não promete volume de consultas nem renda." },
    ],
    actions: [
      { label: "Cadastrar grátis", to: "/cadastro-profissional" },
      { label: "Sou farmácia", to: "/farmacias-parceiras" },
      { label: "Perguntas frequentes", to: "/perguntas-frequentes" },
    ],
  },
];

export const contentPageByPath = (path: string) => CONTENT_PAGES.find((p) => p.path === path);
