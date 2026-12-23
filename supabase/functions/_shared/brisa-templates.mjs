// Textos oficiais da Enfª Brisa: fonte única para as funções do servidor (Deno) e os robôs da VPS (Node).
// Decisões do Dr. Edilson (25/11/2026):
//  - a IA nunca usa nome de médico: é sempre "Enfª Brisa, assistente virtual";
//  - supervisão técnica: Dra. Suelen Naves Rodrigues (CRM 49354/PR), igual ao rodapé do site;
//  - Dr. Edilson só como fundador; sem promessa de renda; convite a médico só manual, a médico verificado, com SAIR.
// Regras de texto: verdade (nada que o sistema não confirmou), frases curtas, um próximo passo por mensagem,
// sem diagnóstico/prescrição/produto/dose, sem promessa de resultado ou de renda.

import { formatDoctorAddressing } from './whatsapp-outreach-guard.mjs';

export const SITE = 'https://www.plantayraiz.com.br';
export const PATIENT_PAY_LINK = `${SITE}/pagar/orientacao-tecnica?utm_source=whatsapp`;
export const DOCTOR_SIGNUP_LINK = `${SITE}/cadastro-profissional`;
export const CLINIC_PAGE_LINK = `${SITE}/presencial/1cor-umcor-barueri-alphaville`;
export const CLINIC_MAP_LINK = `${SITE}/presencial`;
export const CLINIC_PANEL_LINK = `${SITE}/clinica/painel`;
export const DOCTORS_LIST_LINK = `${SITE}/profissionais`;

export const BRISA_IDENTITY = 'Enfª Brisa, assistente virtual';
export const BRISA_SIGNATURE = 'Enfª Brisa, assistente virtual · Planta y Raiz';
// Mesma razão social do cartão CNPJ em todo modelo. As mensagens (inclusive a médicos) citam a marca e o CNPJ:
// a razão social do MEI contém o nome do fundador, e mensagens a médicos nunca citam o Dr. Edilson.
export const COMPANY_LEGAL_NAME = '30.740.319 EDILSON BEZERRA DA SILVA';
export const COMPANY_CNPJ = '30.740.319/0001-14';
export const COMPANY_LINE = `Planta y Raiz (CNPJ ${COMPANY_CNPJ})`;
export const OPT_OUT_FOOTER = 'Se não quiser receber, responda SAIR.';
export const TECH_SUPERVISOR = 'Dra. Suelen Naves Rodrigues (CRM 49354/PR)';
export const SUPERVISION_LINE = `supervisão técnica da ${TECH_SUPERVISOR}`;
export const FOUNDER_LINE =
  'Dr. Edilson Bezerra, médico com mais de 10 anos de experiência em medicina integrativa, CEO e fundador da Planta y Raiz';

export const OT_PRICE_LABEL = 'R$ 30';
// Iguais à tabela oficial (payment-catalog.ts: consulta_chat 100, consulta_video 150); um teste confere.
export const CONSULT_CHAT_PRICE_LABEL = 'R$ 100';
export const CONSULT_VIDEO_PRICE_LABEL = 'R$ 150';
export const OT_DESCRIPTION =
  `A Orientação Técnica (${OT_PRICE_LABEL}) é com a ${BRISA_IDENTITY}, com ${SUPERVISION_LINE}. ` +
  'É educativa e é só o início do cuidado: não é consulta, não diagnostica e não prescreve.';

export const T = {
  identity: `Sou a ${BRISA_IDENTITY} da ${COMPANY_LINE}. A equipe humana acompanha. Como posso ajudar?`,
  patientGreeting: (name = '') =>
    `Olá${name ? ', ' + name : ''}! Sou a ${BRISA_IDENTITY} da Planta y Raiz (a equipe humana acompanha). ` +
    `Para começar seu atendimento pela Orientação Técnica (${OT_PRICE_LABEL}): ${PATIENT_PAY_LINK}. Se preferir, me conte o que te trouxe até aqui.`,
  patientGreetingAgain: `Pode me contar o que você precisa? Para começar o atendimento: ${PATIENT_PAY_LINK}`,
  doctorGreeting: (name = '') =>
    `Olá${name ? ', ' + name : ''}! Sou a ${BRISA_IDENTITY} da Planta y Raiz (a equipe humana acompanha). Como posso ajudar no seu cadastro profissional?`,
  doctorGreetingAgain: 'Como posso ajudar no seu cadastro profissional?',
  coldContactGreeting:
    `Olá! Sou a ${BRISA_IDENTITY} da Planta y Raiz. Como posso ajudar? Se não desejar mais mensagens, responda SAIR.`,
  paymentClaim:
    'O pagamento é confirmado automaticamente pelo Mercado Pago, não por mensagem ou comprovante. ' +
    `Assim que ele aprovar, o acesso abre sozinho na mesma tela. Se ainda não pagou, o link é: ${PATIENT_PAY_LINK}`,
  documentsReceived: 'Obrigada! Nossa equipe confere os documentos e responde por aqui.',
  doctorDocuments:
    'Para ativar seu consultório: foto do CRM ativo, comprovante de endereço, diploma ou RQE (se tiver) e sua chave Pix. ' +
    `Pode enviar por aqui mesmo ou pelo cadastro: ${DOCTOR_SIGNUP_LINK}`,
  audio: `Ainda não consigo ouvir áudios, pode me escrever? Se quiser começar pela Orientação Técnica (${OT_PRICE_LABEL}): ${PATIENT_PAY_LINK}`,
  audioNeutral: 'Ainda não consigo ouvir áudios, pode me escrever?',
  call: 'Por aqui não atendemos ligações. Pode escrever sua dúvida?',
  emergency: 'Ligue agora para 192 (SAMU) ou procure o pronto-socorro mais próximo. Não espere atendimento por aqui.',
  handoff: 'Vou passar para nossa equipe humana. Retornamos por aqui.',
  optOut: 'Pronto, você não receberá mais mensagens da Planta y Raiz.',
  offTopic: 'Aqui falamos só de atendimento e serviços da Planta y Raiz.',
  noMedicationSale:
    `A Planta y Raiz não vende nem entrega medicamentos ou produtos derivados de cannabis. Você pode começar pela Orientação Técnica educativa (${OT_PRICE_LABEL}): ${PATIENT_PAY_LINK}`,
  medicalBoundary:
    `Quem avalia isso é o médico na consulta; não fazemos diagnóstico nem indicamos medicamento ou dose por aqui. Para começar pela Orientação Técnica educativa (${OT_PRICE_LABEL}): ${PATIENT_PAY_LINK}`,
  presencial:
    'Temos atendimento presencial na clínica parceira 1Cor, em Barueri/Alphaville (SP), ao lado da estação Barueri da CPTM. ' +
    `Consulta R$ 450 (a partir de 05/01/2027) e exames do coração. Dias, valores, rota e agendamento: ${CLINIC_PAGE_LINK}`,
  clinicPartner:
    `Para incluir sua clínica na nossa rede presencial, abra ${CLINIC_MAP_LINK} e toque em "Cadastre sua clínica". A equipe responde em até 12 horas.`,
  clinicReport:
    `Os relatórios e a agenda da clínica ficam no painel, com o login da clínica: ${CLINIC_PANEL_LINK}. Por segurança, não envio esses dados por aqui.`,
  otExplained: OT_DESCRIPTION + ` Para começar: ${PATIENT_PAY_LINK}`,
  /** Profissional (fisioterapeuta etc.) perguntando se paga algo: verdade sobre custo, sem promessa. */
  professionalCost:
    'O cadastro profissional é gratuito. A plataforma fica com 7% de cada consulta paga (você recebe 93% via Pix) e o plano Médico VIP (R$ 99/mês) é opcional. ' +
    `Hoje a vitrine atende médicos com CRM ativo; o cadastro é em ${DOCTOR_SIGNUP_LINK}.`,
  /**
   * Convite a médico: SÓ envio manual do admin, em horário comercial (Seg-Sáb 9h-19h BRT),
   * para médico com CRM confirmado. Jamais prefixa "Dr(a)." sem CRM confirmado e bloqueia PJ/empresas.
   */
  doctorInvite: (name = '', options = {}) => {
    const addressing = formatDoctorAddressing({
      name,
      crm: options?.crm || '',
      crmState: options?.crmState || options?.crm_state || '',
      councilType: options?.councilType || options?.council_type || '',
      crmConfirmed: Boolean(options?.crmConfirmed),
      email: options?.email || '',
      specialty: options?.specialty || '',
      company: options?.company || '',
    });
    if (!addressing.allowed) return '';
    return doctorWelcome(addressing.salutation);
  },
};

/**
 * Boas-vindas a profissional cadastrado, em até 6 linhas (dono, 13/12/2026): sem "não temos médicos
 * contratados" (há atendimento presencial na 1Cor), sem o nome do Dr. Edilson, com link do cadastro,
 * opção SAIR e assinatura da Enfª Brisa.
 */
export function doctorWelcome(salutation = '') {
  return [
    `${salutation ? `Olá, ${salutation}!` : 'Olá!'} Conheça a Planta y Raiz — atenda de onde estiver. Aqui você é bem mais que médico prescritor.`,
    'Cadastro gratuito com consultório virtual (vídeo, chat, prontuário e receita digital) e repasse de 93% de cada consulta paga (taxa de 7%).',
    'Também temos atendimento presencial na clínica parceira 1Cor, em Barueri (SP).',
    `Cadastre-se grátis: ${DOCTOR_SIGNUP_LINK}`,
    OPT_OUT_FOOTER,
    BRISA_SIGNATURE,
  ].join('\n');
}

/** Frases que nenhum texto do agente pode conter (verificado por teste automático). */
export const FORBIDDEN_PHRASES = [
  /recebemos sua mensagem sobre o pagamento/i,
  /pagamento informado/i,
  /recebemos\.? o acesso é liberado/i,
  /Edilson Bezerra ON/i,
  /você foi selecionad[oa]/i,
  /você foi escolhid[oa]/i,
  /selecionado\(a\)/i,
  /m[eé]dic[oa](?:\(a\)|s)?\s+prescritor(?:es|as|\(a\))?\s+s[oó]ci[oa](?:\(a\)|s)?/i,
  /s[oó]ci[oa](?:\(a\))?\s+prescritor/i,
  /participação nos lucros|distribuição de lucros/i,
  /taxa\s+zero/i,
  /100%\s+de\s+repasse|repasse\s+(?:l[ií]quido\s+)?de\s+100%/i,
  /medicina canabin[oó]ide/i,
  /rodando bem em todos os par[aâ]metros/i,
  /R\$ ?(15|45)\.000/i,
  /renda (mensal )?vital[ií]cia/i,
  /3ª gera[cç][aã]o|3 gera[cç][oõ]es/i,
  /persona do (Dr|\$\{DOCTOR)/i,
  /supervisionad[oa] pelo (médico )?Dr\.? Edilson/i,
  /melhor plataforma do planeta/i,
  // Auditoria do WhatsApp (13/12/2026)
  /melhor e mais completa cl[ií]nica digital do planeta/i,
  /com apenas r\$ ?30/i,
  /assist[eê]ncia jur[ií]dica de ponta a ponta/i,
  /temos paciente esperando/i,
  /bezerra med/i,
  /wecann planta y ra[ií]z/i,
  /n[ãa]o temos m[eé]dicos contratados/i,
  /n[ãa]o prestamos servi[cç]os cl[ií]nicos/i,
];
