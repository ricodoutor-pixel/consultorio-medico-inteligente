export const STANDARD_CONSULTATION_SPLIT = { doctorPercent: 93, platformPercent: 7 } as const;

/** Standard onboarding never asserts approval, an active paid plan or instant payouts. */
export function buildStandardDoctorWelcome(salutation: string, doctorId: string): string {
  const profileUrl = `https://www.plantayraiz.com.br/profissionais/${encodeURIComponent(doctorId)}`;
  return `Olá, ${salutation}! Sou a Enfª Brisa, assistente virtual da Planta y Raiz. 🌿

Bem-vinda(o)! Oferecemos tecnologia para sua prática médica independente: consultório virtual, agenda, chat e vídeo, preservando sua autonomia clínica.

Seu cadastro e documentos passam por conferência humana; anexar arquivos não significa aprovação, e uma imagem de assinatura não substitui a assinatura digital exigida nas receitas.

Depois da aprovação e da regularização do contrato, acesse https://www.plantayraiz.com.br/consultorio e vire a chave ON para ficar online: assim o sistema poderá encaminhar ofertas de consultas conforme sua disponibilidade e a fila, sem garantia de pacientes; ao encerrar, volte para OFF.

Compartilhe seu link com pacientes, nas redes sociais e para retornos do consultório, respeitando a indicação clínica: ${profileUrl}

Nas consultas, ${STANDARD_CONSULTATION_SPLIT.doctorPercent}% do valor pago é destinado ao médico e ${STANDARD_CONSULTATION_SPLIT.platformPercent}% à plataforma; o saldo é liberado conforme a conclusão e avaliação do atendimento, e o saque para a conta cadastrada segue as condições do Mercado Pago — não é um depósito instantâneo garantido.

Se não quiser receber mais avisos, responda SAIR.`;
}