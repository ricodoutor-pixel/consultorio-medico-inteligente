// Catálogo único de nomes de pagamento (tabela public.payment_services).
// Toda função que cria pagamento lê o nome exibido ao pagador, o valor e o
// descritor da fatura desta tabela. Se a leitura falhar, usa o espelho
// embutido abaixo (mantido em sincronia com a tabela) para nunca bloquear
// uma cobrança. Serviço sem cadastro usa "Serviço Planta y Raiz" e gera
// aviso no log para o administrador cadastrar o nome.

export interface PaymentService {
  code: string;
  display_name: string;
  description?: string;
  category_id?: string;
  amount_brl: number;
  descriptor: string;
  recurring: boolean;
  active: boolean;
}

/** Descrição comercial, nunca o nome do titular bancário do Pix. */
export function formatPaymentName(raw: unknown): string {
  const suffix = " — Planta y Raiz";
  const name = String(raw ?? "")
    .replace(/planta\s*(?:y|e|&)\s*ra[ií]z/gi, "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\(\s*\)/g, "")
    .replace(/\s+/g, " ")
    .replace(/^[\s—–-]+|[\s—–-]+$/g, "")
    .trim() || "Serviço";
  return name.slice(0, 255 - suffix.length).trimEnd() + suffix;
}

export const FALLBACK_DESCRIPTOR = "PLANTAYRAIZ";

/** Descrições curtas em conformidade com CFM/Anvisa (1 frase, sem promessa de cura). */
export const SERVICE_DESCRIPTIONS: Record<string, string> = {
  orientacao_tecnica: "Orientação inicial com a Enfª Brisa, assistente virtual, sob supervisão técnica. Não substitui consulta médica.",
  orientacao: "Orientação inicial com a Enfª Brisa, assistente virtual, sob supervisão técnica. Não substitui consulta médica.",
  retorno_consulta: "Consulta de retorno com o mesmo profissional.",
  consulta_chat: "Consulta médica online por chat com profissional verificado.",
  consulta_video: "Consulta médica online por vídeo com profissional verificado.",
  consulta_premium: "Consulta por vídeo e chat com o profissional escolhido.",
  consulta_canabinoide: "Consulta médica online especializada com profissional verificado.",
  plano_paciente: "Assinatura mensal de benefícios para pacientes na plataforma Planta y Raiz.",
  plano_medico: "Assinatura mensal Plano Médico Premium: prioridade na fila, ferramentas de IA e consultório digital.",
  plano_medico_ouro: "Assinatura mensal Plano Médico Ouro: prioridade na fila, limites ampliados de IA e ferramentas exclusivas.",
  plano_medico_platina: "Assinatura mensal Plano Médico Platina: prioridade na fila, limites ampliados de IA e ferramentas exclusivas.",
  plano_medico_diamante: "Assinatura mensal Plano Médico Diamante: prioridade na fila, limites ampliados de IA e ferramentas exclusivas.",
  plano_medico_elite: "Assinatura mensal Plano Médico Elite: prioridade na fila, limites ampliados de IA e ferramentas exclusivas.",
  plano_medico_black: "Assinatura mensal Plano Médico Black: prioridade máxima na fila, limites máximos de IA e ferramentas exclusivas.",
  plano_lojista: "Assinatura mensal de infraestrutura para lojistas na plataforma Planta y Raiz.",
  plano_basic: "Assinatura mensal Plano Individual Básico na plataforma Planta y Raiz.",
  plano_professional: "Assinatura mensal Plano Médico Profissional na plataforma Planta y Raiz.",
  plano_premium: "Assinatura mensal Plano Saúde Verde Família na plataforma Planta y Raiz.",
  plano_enterprise: "Assinatura mensal Plano Empresa e Parceiros na plataforma Planta y Raiz.",
  tool_combo_tools: "Combo digital de 11 módulos auxiliares para o consultório virtual Planta y Raiz.",
  teste_mp_conta_nova: "Cobrança de validação técnica da conta Mercado Pago Planta y Raiz.",
};

export function resolveServiceDescription(code: string, fallbackTitle: string): string {
  if (SERVICE_DESCRIPTIONS[code]) return SERVICE_DESCRIPTIONS[code];
  if (code.startsWith("tool_")) {
    return "Módulo digital auxiliar para o consultório virtual na plataforma Planta y Raiz.";
  }
  return fallbackTitle;
}

/** Espelho da tabela payment_services (fallback se o banco estiver indisponível). */
export const FALLBACK_SERVICES: Record<string, PaymentService> = {
  orientacao_tecnica: { code: "orientacao_tecnica", display_name: "Orientação Técnica — Planta y Raiz", description: SERVICE_DESCRIPTIONS.orientacao_tecnica, category_id: "services", amount_brl: 30, descriptor: FALLBACK_DESCRIPTOR, recurring: false, active: true },
  orientacao: { code: "orientacao", display_name: "Orientação Técnica — Planta y Raiz", description: SERVICE_DESCRIPTIONS.orientacao, category_id: "services", amount_brl: 30, descriptor: FALLBACK_DESCRIPTOR, recurring: false, active: true },
  retorno_consulta: { code: "retorno_consulta", display_name: "Retorno — Planta y Raiz", description: SERVICE_DESCRIPTIONS.retorno_consulta, category_id: "services", amount_brl: 90, descriptor: FALLBACK_DESCRIPTOR, recurring: false, active: true },
  consulta_chat: { code: "consulta_chat", display_name: "Consulta por Chat — Planta y Raiz", description: SERVICE_DESCRIPTIONS.consulta_chat, category_id: "services", amount_brl: 100, descriptor: FALLBACK_DESCRIPTOR, recurring: false, active: true },
  consulta_video: { code: "consulta_video", display_name: "Consulta por Vídeo — Planta y Raiz", description: SERVICE_DESCRIPTIONS.consulta_video, category_id: "services", amount_brl: 150, descriptor: FALLBACK_DESCRIPTOR, recurring: false, active: true },
  consulta_premium: { code: "consulta_premium", display_name: "Consulta Premium — Planta y Raiz", description: SERVICE_DESCRIPTIONS.consulta_premium, category_id: "services", amount_brl: 180, descriptor: FALLBACK_DESCRIPTOR, recurring: false, active: true },
  consulta_canabinoide: { code: "consulta_canabinoide", display_name: "Consulta Especializada — Planta y Raiz", description: SERVICE_DESCRIPTIONS.consulta_canabinoide, category_id: "services", amount_brl: 250, descriptor: FALLBACK_DESCRIPTOR, recurring: false, active: true },
  plano_paciente: { code: "plano_paciente", display_name: "Plano Paciente — Planta y Raiz", description: SERVICE_DESCRIPTIONS.plano_paciente, category_id: "services", amount_brl: 99, descriptor: FALLBACK_DESCRIPTOR, recurring: true, active: true },
  plano_medico: { code: "plano_medico", display_name: "Plano Médico Premium — Planta y Raiz", description: SERVICE_DESCRIPTIONS.plano_medico, category_id: "services", amount_brl: 99, descriptor: FALLBACK_DESCRIPTOR, recurring: true, active: true },
  plano_medico_ouro: { code: "plano_medico_ouro", display_name: "Plano Médico Ouro — Planta y Raiz", description: SERVICE_DESCRIPTIONS.plano_medico_ouro, category_id: "services", amount_brl: 199, descriptor: FALLBACK_DESCRIPTOR, recurring: true, active: true },
  plano_medico_platina: { code: "plano_medico_platina", display_name: "Plano Médico Platina — Planta y Raiz", description: SERVICE_DESCRIPTIONS.plano_medico_platina, category_id: "services", amount_brl: 349, descriptor: FALLBACK_DESCRIPTOR, recurring: true, active: true },
  plano_medico_diamante: { code: "plano_medico_diamante", display_name: "Plano Médico Diamante — Planta y Raiz", description: SERVICE_DESCRIPTIONS.plano_medico_diamante, category_id: "services", amount_brl: 599, descriptor: FALLBACK_DESCRIPTOR, recurring: true, active: true },
  plano_medico_elite: { code: "plano_medico_elite", display_name: "Plano Médico Elite — Planta y Raiz", description: SERVICE_DESCRIPTIONS.plano_medico_elite, category_id: "services", amount_brl: 999, descriptor: FALLBACK_DESCRIPTOR, recurring: true, active: true },
  plano_medico_black: { code: "plano_medico_black", display_name: "Plano Médico Black — Planta y Raiz", description: SERVICE_DESCRIPTIONS.plano_medico_black, category_id: "services", amount_brl: 1500, descriptor: FALLBACK_DESCRIPTOR, recurring: true, active: true },
  plano_lojista: { code: "plano_lojista", display_name: "Plano Lojista — Planta y Raiz", description: SERVICE_DESCRIPTIONS.plano_lojista, category_id: "services", amount_brl: 99, descriptor: FALLBACK_DESCRIPTOR, recurring: true, active: true },
  plano_basic: { code: "plano_basic", display_name: "Plano Individual Básico — Planta y Raiz", description: SERVICE_DESCRIPTIONS.plano_basic, category_id: "services", amount_brl: 49.9, descriptor: FALLBACK_DESCRIPTOR, recurring: true, active: true },
  plano_professional: { code: "plano_professional", display_name: "Plano Médico Profissional — Planta y Raiz", description: SERVICE_DESCRIPTIONS.plano_professional, category_id: "services", amount_brl: 99.9, descriptor: FALLBACK_DESCRIPTOR, recurring: true, active: true },
  plano_premium: { code: "plano_premium", display_name: "Plano Saúde Verde Família — Planta y Raiz", description: SERVICE_DESCRIPTIONS.plano_premium, category_id: "services", amount_brl: 199.9, descriptor: FALLBACK_DESCRIPTOR, recurring: true, active: true },
  plano_enterprise: { code: "plano_enterprise", display_name: "Plano Empresa & Parceiros — Planta y Raiz", description: SERVICE_DESCRIPTIONS.plano_enterprise, category_id: "services", amount_brl: 499.9, descriptor: FALLBACK_DESCRIPTOR, recurring: true, active: true },
  tool_combo_tools: { code: "tool_combo_tools", display_name: "Combo 11 Módulos Consultório Digital — Planta y Raiz", description: SERVICE_DESCRIPTIONS.tool_combo_tools, category_id: "services", amount_brl: 97, descriptor: FALLBACK_DESCRIPTOR, recurring: false, active: true },
  tool_cardiaco: { code: "tool_cardiaco", display_name: "Módulo Monitor Cardíaco — Planta y Raiz", category_id: "services", amount_brl: 29.9, descriptor: FALLBACK_DESCRIPTOR, recurring: false, active: true },
  tool_fundoscopia: { code: "tool_fundoscopia", display_name: "Módulo Fundo de Olho — Planta y Raiz", category_id: "services", amount_brl: 29.9, descriptor: FALLBACK_DESCRIPTOR, recurring: false, active: true },
  tool_oximetria: { code: "tool_oximetria", display_name: "Módulo Oximetria Óptica — Planta y Raiz", category_id: "services", amount_brl: 29.9, descriptor: FALLBACK_DESCRIPTOR, recurring: false, active: true },
  tool_dermatoscopia: { code: "tool_dermatoscopia", display_name: "Módulo Dermatoscopia Digital — Planta y Raiz", category_id: "services", amount_brl: 29.9, descriptor: FALLBACK_DESCRIPTOR, recurring: false, active: true },
  tool_mobilidade: { code: "tool_mobilidade", display_name: "Módulo Mobilidade Articular — Planta y Raiz", category_id: "services", amount_brl: 29.9, descriptor: FALLBACK_DESCRIPTOR, recurring: false, active: true },
  tool_estetoscopio: { code: "tool_estetoscopio", display_name: "Módulo Estetoscópio Digital IA — Planta y Raiz", category_id: "services", amount_brl: 29.9, descriptor: FALLBACK_DESCRIPTOR, recurring: false, active: true },
  tool_pulmonar: { code: "tool_pulmonar", display_name: "Módulo Ausculta Pulmonar IA — Planta y Raiz", category_id: "services", amount_brl: 29.9, descriptor: FALLBACK_DESCRIPTOR, recurring: false, active: true },
  tool_tremor: { code: "tool_tremor", display_name: "Módulo Tremorometria IA — Planta y Raiz", category_id: "services", amount_brl: 29.9, descriptor: FALLBACK_DESCRIPTOR, recurring: false, active: true },
  tool_urine: { code: "tool_urine", display_name: "Módulo Urinálise IA — Planta y Raiz", category_id: "services", amount_brl: 29.9, descriptor: FALLBACK_DESCRIPTOR, recurring: false, active: true },
  tool_acuity: { code: "tool_acuity", display_name: "Módulo Acuidade Visual — Planta y Raiz", category_id: "services", amount_brl: 29.9, descriptor: FALLBACK_DESCRIPTOR, recurring: false, active: true },
  tool_gps: { code: "tool_gps", display_name: "Módulo Rastreador GPS Cardíaco — Planta y Raiz", category_id: "services", amount_brl: 29.9, descriptor: FALLBACK_DESCRIPTOR, recurring: false, active: true },
};

type Sb = { from: (t: string) => any };

/** Lê a tabela payment_services; em falha, devolve o espelho embutido. */
export async function getPaymentServices(sb: Sb): Promise<Record<string, PaymentService>> {
  try {
    const { data, error } = await sb.from("payment_services").select("code, display_name, amount_brl, descriptor, recurring, active");
    if (error || !data || data.length === 0) {
      console.warn("[payment-catalog] tabela indisponível, usando espelho embutido:", error?.message ?? "vazia");
      return { ...FALLBACK_SERVICES };
    }
    const map: Record<string, PaymentService> = {};
    for (const row of data as any[]) {
      const displayName = formatPaymentName(row.display_name);
      map[row.code] = {
        code: row.code,
        display_name: displayName,
        description: row.description ? String(row.description) : resolveServiceDescription(row.code, displayName),
        category_id: row.category_id ? String(row.category_id) : "services",
        amount_brl: Number(row.amount_brl),
        descriptor: sanitizeDescriptor(String(row.descriptor || FALLBACK_DESCRIPTOR)),
        recurring: Boolean(row.recurring),
        active: Boolean(row.active),
      };
    }
    return map;
  } catch (e) {
    console.warn("[payment-catalog] erro ao ler tabela, usando espelho:", (e as Error).message);
    return { ...FALLBACK_SERVICES };
  }
}

/** Descritor da fatura: maiúsculas, sem acentos, até 16 caracteres. */
export function sanitizeDescriptor(raw: string): string {
  const clean = raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 16);
  return clean || FALLBACK_DESCRIPTOR;
}

/**
 * Nome exibido ao pagador para um código de serviço. Serviço sem cadastro
 * usa "Serviço Planta y Raiz" e registra aviso para o administrador.
 */
export function resolveDisplayName(catalog: Record<string, PaymentService>, code: string): string {
  const svc = catalog[code];
  if (svc?.active && svc.display_name) return formatPaymentName(svc.display_name);
  console.warn(`[payment-catalog] ATENÇÃO ADMIN: serviço sem nome cadastrado na tabela payment_services: "${code}" — usando nome genérico.`);
  return formatPaymentName("Serviço");
}

/**
 * Item do Mercado Pago com o nome exato do serviço: id (sku), título,
 * descrição curta (CFM/Anvisa) e categoria adequada (services ou produto físico).
 */
export function mpItem(
  id: string,
  title: string,
  unitPrice: number,
  quantity = 1,
  opts?: { description?: string; category_id?: string },
) {
  const code = String(id || "servico").slice(0, 64);
  return {
    id: code,
    title,
    description: opts?.description || resolveServiceDescription(code, title),
    category_id: opts?.category_id || "services",
    quantity,
    unit_price: Number(Number(unitPrice).toFixed(2)),
    currency_id: "BRL",
  };
}

/**
 * Campos extras de um Pix direto (v1/payments): descritor da fatura e o item
 * do serviço em additional_info, para o pagador e o MP verem o que foi pago.
 */
export function pixServiceInfo(
  id: string,
  title: string,
  amount: number,
  descriptor = FALLBACK_DESCRIPTOR,
  opts?: { description?: string; category_id?: string },
) {
  const { currency_id: _currency, ...item } = mpItem(id, title, amount, 1, opts);
  return {
    statement_descriptor: sanitizeDescriptor(descriptor),
    additional_info: { items: [item] },
  };
}

/**
 * Aviso exibido nas telas de Pix acima do QR Code.
 * No Pix, o banco pode exibir a razão social do MEI vinculada à conta Mercado Pago.
 */
export const PIX_RECEIVER_NOTICE =
  "Recebedor: Planta y Raiz (CNPJ 30.740.319/0001-14). No app do seu banco, pode aparecer a razão social do MEI vinculada à conta Mercado Pago. Confira o serviço e o valor antes de pagar.";

export const OFFICIAL_RECEIVER_NAME = "Planta y Raiz Ltda";

/** Garante que o recebedor exibido na tela do Pix seja Planta y Raiz Ltda (nunca "Doutor Rico Ltda"). */
export function normalizeReceiverName(raw: unknown): string {
  const val = String(raw ?? "").trim();
  if (!val || /doutor\s*rico|rico\s*doutor/i.test(val)) {
    return OFFICIAL_RECEIVER_NAME;
  }
  return val;
}

const CONSULTATION_SKU_MAP: Record<string, string> = {
  video: "consulta_video",
  consulta_video: "consulta_video",
  chat: "consulta_chat",
  consulta_chat: "consulta_chat",
  retorno: "retorno_consulta",
  renovacao: "retorno_consulta",
  retorno_consulta: "retorno_consulta",
  premium: "consulta_premium",
  consulta_premium: "consulta_premium",
};

/** Converte modalidade ou código em SKU oficial da tabela payment_services. */
export function resolveConsultationSku(typeOrSku: unknown): string | null {
  const key = String(typeOrSku ?? "").trim().toLowerCase();
  return CONSULTATION_SKU_MAP[key] ?? null;
}

