/**
 * scripts/brisa_onboarding_config.mjs
 * 
 * Diretrizes Oficiais do Dr. Edilson Bezerra da Silva para o Onboarding Médico
 * Ecossistema Enfermeira Brisa v2 — Planta y Raíz Ltda
 */

export const BRISA_CONFIG = {
  // 🛡️ MODO DE SEGURANÇA DRY-RUN
  // true = calcula e registra tudo, mas não dispara requisições reais de envio para o WhatsApp
  // Desligado apenas quando BRISA_DRY_RUN=false for explicitamente fornecido (getter dinâmico pós-dotenv)
  get DRY_RUN() {
    return process.env.BRISA_DRY_RUN !== 'false';
  },

  // 1. ORIGEM DO CONTATO (RESPOSTA PADRÃO LGPD)
  ORIGEM_CONTATO_LGPD: "Localizamos seu contato público profissional divulgado em diretórios médicos abertos e guias de saúde, em conformidade com as diretrizes de prospecção profissional da LGPD.",

  // 2. MODELO DE REPASSE E MONETIZAÇÃO
  POLITICA_COMERCIAL: {
    ofertaGancho: "Prioridade no rodízio de pacientes e ferramentas de IA com o Plano Premium (R$ 99/mês).",
    regraPadrao: "Repasse instantâneo via PIX com retenção de apenas 7% da plataforma (o médico retém 93% líquido de cada consulta).",
    percentualMedicoPadrao: 93,
    taxaPlataformaPadrao: 7,
    tipoRepasse: "PIX Instantâneo"
  },

  // 3. PRAZO OFICIAL DE APROVAÇÃO
  PRAZO_APROVACAO: {
    textoOficial: "Em até 24 a 48 horas úteis",
    horasMinimas: 24,
    horasMaximas: 48,
    diasUteis: true
  },

  // 4. DOCUMENTOS OBRIGATÓRIOS (KYC MÉDICO)
  DOCUMENTOS_OBRIGATORIOS: [
    {
      tipo: "crm",
      nome: "Foto do documento profissional (CRM ativo)",
      descricao: "Carteira profissional do CRM ou certidão do Conselho Regional de Medicina",
      obrigatorio: true
    },
    {
      tipo: "comprovante_residencia",
      nome: "Comprovante de endereço/residência recente",
      descricao: "Conta de consumo ou extrato recente emitido nos últimos 90 dias",
      obrigatorio: true
    },
    {
      tipo: "diploma_ou_rqe",
      nome: "Cópia do Diploma de Medicina ou Certificado de Especialidade/RQE",
      descricao: "Diploma de graduação em Medicina ou comprovante de Registro de Qualificação de Especialista (RQE)",
      obrigatorio: true
    },
    {
      tipo: "chave_pix",
      nome: "Chave PIX vinculada ao titular",
      descricao: "Chave PIX (CPF, e-mail, telefone ou aleatória) de mesma titularidade para liquidação imediata",
      obrigatorio: true
    }
  ],

  // IDENTIDADE OFICIAL PADRONIZADA (19/11/2026)
  EMPRESA: {
    nomeFantasia: "Planta y Raiz",
    razaoSocial: "Bezerra Med Soluções Integradas Ltda.",
    cnpj: "30.740.319/0001-14",
  },

  // CANAIS E URLS OFICIAIS VERIFICADOS
  URLS: {
    site: "https://www.plantayraiz.com.br",
    cadastroProfissional: "https://www.plantayraiz.com.br/cadastro-profissional",
    profissionais: "https://www.plantayraiz.com.br/profissionais",
    orientacaoTecnica: "https://www.plantayraiz.com.br/orientacao-tecnica",
    telemedicina: "https://www.plantayraiz.com.br/telemedicina",
    agendamento: "https://www.plantayraiz.com.br/agendamento",
    precos: "https://www.plantayraiz.com.br/precos",
    cadastroPaciente: "https://www.plantayraiz.com.br/cadastro",
    cadastroFarmacia: "https://www.plantayraiz.com.br/cadastro-farmacia",
    indicacoes: "https://www.plantayraiz.com.br/indicacoes",
    reembolso: "https://www.plantayraiz.com.br/reembolso",
    whatsappOficial: "https://wa.me/5511991363154"
  },

  // REGRA DE HORÁRIO COMERCIAL SEGURO (estritamente Seg–Sáb, 09h–19h BRT)
  HORARIO_COMERCIAL: {
    inicioHora: 9,
    fimHora: 19,
    diasPermitidos: [1, 2, 3, 4, 5, 6], // Segunda a Sábado (Domingo bloqueado)
    timeZone: "America/Sao_Paulo"
  }
};

import { formatDoctorAddressing } from '../supabase/functions/_shared/whatsapp-outreach-guard.mjs';

/**
 * Monta o texto de resposta sobre a origem do contato com saudação contextual
 */
export function buildLgpdOriginReply(contactName = '') {
  const saudacao = contactName ? `${contactName}, ` : '';
  return `${saudacao}${BRISA_CONFIG.ORIGEM_CONTATO_LGPD}\n\nNosso propósito é apresentar a profissionais com registro ativo em conselho a plataforma Planta y Raiz (${BRISA_CONFIG.EMPRESA.razaoSocial}, CNPJ ${BRISA_CONFIG.EMPRESA.cnpj}), com cadastro gratuito, prontuário CFM e repasse de 93% via PIX.`;
}

/**
 * Monta o texto de status do checklist de documentos KYC
 */
export function buildKycChecklistReply(contactName = '', docsRecebidos = []) {
  const saudacao = contactName ? `Olá, ${contactName}! ` : 'Olá! ';
  const recebidosSet = new Set(docsRecebidos.map(d => d.toLowerCase()));

  const linhas = BRISA_CONFIG.DOCUMENTOS_OBRIGATORIOS.map((doc, idx) => {
    const ok = recebidosSet.has(doc.tipo.toLowerCase());
    const icone = ok ? '✅' : '⏳';
    const status = ok ? '*[Recebido]*' : '*[Pendente]*';
    return `${icone} ${idx + 1}. ${doc.nome}: ${status}`;
  });

  const todosRecebidos = BRISA_CONFIG.DOCUMENTOS_OBRIGATORIOS.every(d => recebidosSet.has(d.tipo.toLowerCase()));

  let conclusao = '';
  if (todosRecebidos) {
    conclusao = `\n🎉 *Todos os documentos obrigatórios foram recebidos!*\nNossa equipe humana está analisando seu cadastro com prazo de *${BRISA_CONFIG.PRAZO_APROVACAO.textoOficial}*. Avisaremos por aqui assim que concluir.`;
  } else {
    conclusao = `\nVocê pode enviar os itens pendentes por aqui (foto ou PDF). Após o envio completo, a análise humana leva *${BRISA_CONFIG.PRAZO_APROVACAO.textoOficial}*.`;
  }

  return `${saudacao}Recebemos seus arquivos com segurança.\n\n📋 *Status do seu Credenciamento:*\n${linhas.join('\n')}\n${conclusao}`;
}

/**
 * Mensagem do convite oficial (exclusiva para envio manual do admin a médicos com CRM confirmado).
 * Bloqueia PJ/empresas/não-médicos e jamais prefixa "Dr(a)." sem CRM confirmado.
 */
export function buildOfficialInvitationMessage(contactName = '', options = {}) {
  const addressing = formatDoctorAddressing({
    name: contactName,
    crm: options?.crm || '',
    crmState: options?.crmState || options?.crm_state || '',
    councilType: options?.councilType || options?.council_type || '',
    crmConfirmed: Boolean(options?.crmConfirmed),
    email: options?.email || '',
    specialty: options?.specialty || '',
    company: options?.company || '',
  });
  if (!addressing.allowed) return '';
  const saudacao = addressing.salutation ? `Olá, ${addressing.salutation}` : 'Olá';
  return `*Bem-vindo à Planta y Raíz — ${saudacao} | Como funciona o seu Consultório Virtual e Modelo de Parceria Profissional Planta y Raíz.*

Prezado(a) Colega Médico(a) e Profissional da Saúde,

É com grande satisfação que damos as boas-vindas à Planta y Raíz.

Queremos compartilhar com transparência o propósito da nossa plataforma: nós não prestamos serviços clínicos a pacientes e não temos médicos contratados; nossa tecnologia existe exclusivamente para servir a você, médico e profissional da saúde. Desenvolvemos um ecossistema completo de telemedicina para que você tenha autonomia, segurança jurídica e tecnologia de ponta para atender os seus próprios pacientes.

Diferente de outras plataformas no mercado que realizam captação e direcionamento em massa de pacientes, o nosso modelo é desenhado para empoderar, dar assistência e atender o médico e a sua prática profissional, protegendo a relação médico-paciente. Não temos campanhas de marketing direcionadas a pacientes e isso nunca será a nossa prioridade.

*1. O que você recebe no Cadastro Gratuito*
Ao realizar o seu cadastro na plataforma, sem qualquer taxa de adesão ou mensalidade inicial, você passa a ter acesso imediato a:

• *Consultório Virtual Completo:* Ambiente integrado com sala de teleconsulta por vídeo criptografada, gestão de prontuário, histórico de atendimentos e emissão de orientações.
• *Card Público com Exposição Institucional:* Uma página pública de perfil profissional, indexada nos motores de busca, contendo sua biografia, CRM, áreas de atuação e qualificações.
• *Link Personalizado Exclusivo:* Um link direto (plantayraiz.com.br/profissionais) para você divulgar em suas redes sociais, bio do Instagram, WhatsApp e cartões de visita.

*2. Como Funciona a Dinâmica de Pacientes e Consultas*
A lógica operacional da Planta y Raíz é simples e justa:

*Seus Pacientes Próprios (Canal Direto):*
• Você compartilha o seu link personalizado com os seus seguidores e contatos.
• O paciente acessa diretamente o seu perfil, escolhe o horário disponível na sua agenda e realiza o pagamento via Pix ou cartão.
• A plataforma processa a cobrança de forma automatizada e com total segurança antifraude, retendo apenas uma taxa operacional de 7% por consulta concluída para cobrir custos de gateway, hospedagem e infraestrutura de telemedicina.
• Os 93% restantes (Repasse líquido de 93%) são transferidos integralmente para você.

*Distribuição de Pacientes Remanescentes (Tráfego Orgânico da Plataforma):*
• Pacientes espontâneos que encontram o portal institucional sem a indicação direta de um profissional específico são direcionados prioritariamente para os médicos assinantes mensalistas.
• Os profissionais cadastrados no plano gratuito participam dessa distribuição como fila de apoio: caso nenhum assinante esteja disponível ou online no momento exato em que o paciente busca o atendimento, o algoritmo busca automaticamente os médicos gratuitos que estiverem online e ativos na plataforma naquele instante.

*3. Segurança, Cobrança e Profissionalismo*
Você não precisa se preocupar com maquininhas, conferência manual de comprovantes Pix ou cobrança de pacientes em atraso. Nossa infraestrutura cuida do checkout seguro, da liberação automática da sala de consulta após a confirmação bancária e da proteção dos seus dados sob as diretrizes da LGPD e do Conselho Federal de Medicina.

Seu consultório digital está pronto para operar hoje mesmo, logo após o seu cadastro. Copie e compartilhe o seu link exclusivo com todos e atenda de onde estiver; conte com a nossa retaguarda e expertise técnica para impulsionar a sua prática médica na telemedicina do Brasil.

👉 *Cadastro gratuito:*
${BRISA_CONFIG.URLS.cadastroProfissional}

Atenciosamente,
*Enfª Brisa, assistente virtual — Planta y Raíz*
Plataforma de Infraestrutura e Tecnologia em Saúde · plantayraiz.com.br

_(Para não receber novos avisos, responda SAIR)_`;
}
