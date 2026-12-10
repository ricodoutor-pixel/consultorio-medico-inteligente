export const PHARMACY_TERMS_VERSION = "farmacia-parceria-2026-12-v1";

export const PHARMACY_TERMS_TITLE =
  "Termo de Parceria, LGPD e Conformidade Sanitária para Farmácias — Planta y Raiz";

export const PHARMACY_TERMS_SECTIONS = [
  {
    title: "1. Objeto da Parceria Tecnológica",
    body: "A Planta y Raiz (CNPJ 30.740.319/0001-14) disponibiliza infraestrutura tecnológica de vitrine regional, mapa, contato direto e catálogo técnico para profissionais prescritores. A plataforma não fabrica, não armazena, não vende diretamente e não dispensa medicamentos.",
  },
  {
    title: "2. Conformidade ANVISA — RDC 327/2019 e RDC 660/2022",
    body: "A farmácia parceira declara cumprir integralmente as normas sanitárias da ANVISA, em especial a RDC nº 327/2019 e a RDC nº 660/2022. É estritamente proibida qualquer publicidade, propaganda, promessa terapêutica ou oferta promocional de produtos à base de cannabis ao público geral. Toda dispensação ou venda ocorre exclusivamente mediante apresentação e conferência de receita médica válida sob responsabilidade do farmacêutico responsável técnico (CRF ativo).",
  },
  {
    title: "3. Privacidade e Proteção de Dados (LGPD — Lei nº 13.709/2018)",
    body: "Os dados de pacientes e prescrições eventualmente recebidos pelo estabelecimento devem ser tratados com sigilo rigoroso e finalidade exclusiva de conferência farmacêutica, dispensação e cumprimento de obrigações sanitárias e fiscais, sendo vedado compartilhamento indevido ou uso para marketing não autorizado.",
  },
  {
    title: "4. Cadastro Gratuito, Taxas e Homologação",
    body: "O cadastro da farmácia na plataforma é gratuito, sem taxa de adesão. Sobre pedidos pagos concluídos dentro da plataforma incide taxa tecnológica de 5% (repasse de 95% à farmácia). Planos mensais opcionais oferecem recursos adicionais sem caráter obrigatório. O acesso ao painel é imediato na Etapa 1, mas a exibição pública na vitrine depende do envio dos documentos regulatórios (Etapa 2) e da aprovação manual da equipe administradora.",
  },
] as const;

export const PHARMACY_TERMS_FULL_TEXT = [
  PHARMACY_TERMS_TITLE,
  `Versão: ${PHARMACY_TERMS_VERSION}`,
  ...PHARMACY_TERMS_SECTIONS.map((s) => `${s.title}\n${s.body}`),
].join("\n\n");

export interface PharmacyStep2StatusInput {
  farmaceuticoNome?: string | null;
  crfNumero?: string | null;
  anvisaAfe?: string | null;
  kycDocs?: Record<string, string | null | undefined>;
}

export interface PharmacyCompletionStatus {
  percent: number;
  completedStep2: number;
  totalStep2: number;
  missing: Array<{ key: string; label: string }>;
  isComplete: boolean;
}

export function computePharmacyCompletion(input: PharmacyStep2StatusInput): PharmacyCompletionStatus {
  const docs = input.kycDocs ?? {};
  const hasCrf =
    Boolean(input.farmaceuticoNome?.trim() && input.crfNumero?.trim()) ||
    Boolean(docs.crf_responsavel);
  const hasAlvara = Boolean(input.anvisaAfe?.trim()) || Boolean(docs.alvara_sanitario);
  const hasFachada = Boolean(docs.foto_fachada);
  const hasLogo = Boolean(docs.logo_empresa);
  const hasContrato = Boolean(docs.contrato_social_pdf);

  const checks = [
    { key: "farmaceutico_crf", label: "Farmacêutico responsável + CRF", done: hasCrf },
    { key: "alvara_sanitario", label: "AFE / Alvará sanitário", done: hasAlvara },
    { key: "foto_fachada", label: "Foto da fachada", done: hasFachada },
    { key: "logo_empresa", label: "Logomarca", done: hasLogo },
    { key: "contrato_social_pdf", label: "Contrato social", done: hasContrato },
  ];

  const completedStep2 = checks.filter((c) => c.done).length;
  const percent = 40 + completedStep2 * 12; // 40% na Etapa 1 + 12% por item da Etapa 2 = 100%
  const missing = checks.filter((c) => !c.done).map(({ key, label }) => ({ key, label }));

  return {
    percent,
    completedStep2,
    totalStep2: checks.length,
    missing,
    isComplete: missing.length === 0,
  };
}

export function formatCnpj(raw: string): string {
  const d = raw.replace(/\D/g, "").slice(0, 14);
  if (d.length <= 2) return d;
  if (d.length <= 5) return `${d.slice(0, 2)}.${d.slice(2)}`;
  if (d.length <= 8) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5)}`;
  if (d.length <= 12) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8)}`;
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}

export async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
