export const COUNCIL_CONFIG: Record<string, {
  councilLabel: string;
  councilFull: string;
  councilPlaceholder: string;
  docFrentLabel: string;
  specialtyLabel: string;
  specialtyPlaceholder: string;
  areas: string[];
}> = {
  "Médicos Prescritores": {
    councilLabel: "CRM", councilFull: "Conselho Regional de Medicina", councilPlaceholder: "123456",
    docFrentLabel: "CRM — frente", specialtyLabel: "Especialidade Médica",
    specialtyPlaceholder: "Ex: Clínica Geral, Neurologia, Ortopedia",
    areas: ["Clínica Geral", "Neurologia", "Psiquiatria", "Oncologia", "Ortopedia", "Geriatria", "Medicina de Família", "Medicina do Trabalho", "Medicina Integrativa", "Cannabis Medicinal"],
  },
  "Dentista Prescritor": {
    councilLabel: "CRO", councilFull: "Conselho Regional de Odontologia", councilPlaceholder: "SP-12345",
    docFrentLabel: "CRO — frente", specialtyLabel: "Especialidade Odontológica",
    specialtyPlaceholder: "Ex: Endodontia, Periodontia, Odontopediatria",
    areas: ["Clínico Geral", "Endodontia", "Periodontia", "Odontopediatria", "Cirurgia Bucomaxilofacial", "Ortodontia", "Odontologia do Sono", "Medicina Oral", "Dor Orofacial", "Cannabis Medicinal"],
  },
  "Médico Veterinário Prescritor": {
    councilLabel: "CRMV", councilFull: "Conselho Regional de Medicina Veterinária", councilPlaceholder: "SP-12345",
    docFrentLabel: "CRMV — frente", specialtyLabel: "Espécies Atendidas / Especialidade",
    specialtyPlaceholder: "Ex: Pequenos Animais, Equinos, Silvestre",
    areas: ["Pequenos Animais", "Equinos", "Bovinos", "Aves", "Silvestres", "Animais Exóticos", "Medicina Veterinária Integrativa", "Fitoterapia Veterinária"],
  },
  "Psicologia & Terapias": {
    councilLabel: "CRP", councilFull: "Conselho Regional de Psicologia", councilPlaceholder: "06/12345",
    docFrentLabel: "CRP — frente", specialtyLabel: "Abordagem Terapêutica",
    specialtyPlaceholder: "Ex: TCC, Psicanálise, Terapia Integrativa",
    areas: ["TCC", "Psicanálise", "Terapia Integrativa", "EMDR", "Terapia Sistêmica", "Mindfulness", "Neuropsicologia", "Terapia de Casal", "Psicoterapia Breve"],
  },
  "Nutricionistas": {
    councilLabel: "CRN", councilFull: "Conselho Regional de Nutricionistas", councilPlaceholder: "CRN-3 48291",
    docFrentLabel: "CRN — frente", specialtyLabel: "Especialidade / Foco Nutricional",
    specialtyPlaceholder: "Ex: Nutrição Clínica, Funcional, Fitoterapia e Canabinoides",
    areas: ["Nutrição Clínica", "Nutrição Funcional", "Fitoterapia e Canabinoides", "Nutrição Esportiva", "Modulação Intestinal", "Doenças Crônicas e Inflamatórias", "Nutrição Oncológica", "Saúde da Mulher", "Emagrecimento Saudável", "Longevidade Saudável"],
  },
  "Fisioterapeutas": {
    councilLabel: "CREFITO", councilFull: "Conselho Regional de Fisioterapia e Terapia Ocupacional", councilPlaceholder: "CREFITO-3 189423-F",
    docFrentLabel: "CREFITO — frente", specialtyLabel: "Especialidade / Foco Fisioterapêutico",
    specialtyPlaceholder: "Ex: Dor Crônica, Traumato-Ortopédica, Neurofuncional, Pilates Clínico",
    areas: ["Fisioterapia na Dor Crônica", "Traumato-Ortopédica", "Fisioterapia Neurofuncional", "Fisioterapia Respiratória", "Pilates Clínico", "Reabilitação Postural (RPG)", "Gerontologia e Mobilidade", "Fisioterapia Esportiva", "Saúde da Mulher e Pélvica", "Eletroterapia e Laserterapia"],
  },
  "Biomédicos": {
    councilLabel: "CRBM", councilFull: "Conselho Regional de Biomedicina", councilPlaceholder: "CRBM-3 12345",
    docFrentLabel: "CRBM — frente", specialtyLabel: "Habilitação / Área de Atuação",
    specialtyPlaceholder: "Ex: Análises Clínicas, Terapia Celular, Práticas Integrativas",
    areas: ["Análises Clínicas", "Terapia Celular e Integrativa", "Biomedicina Estética", "Acupuntura Biomédica", "Ozonioterapia", "Patologia Clínica", "Toxicologia", "Genética & Biologia Molecular", "Práticas Integrativas (PICS)", "Diagnóstico por Imagem"],
  },
  "Farmácia Clínica": {
    councilLabel: "CRF", councilFull: "Conselho Regional de Farmácia", councilPlaceholder: "SP-12345",
    docFrentLabel: "CRF — frente", specialtyLabel: "Área de Atuação", specialtyPlaceholder: "Ex: Farmácia Magistral, Oncologia, Cannabis",
    areas: ["Farmácia Hospitalar", "Farmácia Magistral", "Atenção Farmacêutica", "Farmacoterapia", "Cannabis Medicinal", "Cosmetologia"],
  },
  "Enfermagem": {
    councilLabel: "COREN", councilFull: "Conselho Regional de Enfermagem — Enfermeiro", councilPlaceholder: "SP-123456-ENF",
    docFrentLabel: "COREN — frente", specialtyLabel: "Área de Atuação", specialtyPlaceholder: "Ex: UTI, Oncologia, Saúde da Família",
    areas: ["UTI", "Centro Cirúrgico", "Saúde da Família", "Pediatria", "Gerontologia", "Oncologia", "Saúde Mental", "Neonatologia"],
  },
  "Téc. Enfermagem": {
    councilLabel: "COREN-TÉC", councilFull: "Conselho Regional de Enfermagem — Técnico", councilPlaceholder: "SP-123456-TEC",
    docFrentLabel: "COREN Técnico — frente", specialtyLabel: "Área de Atuação", specialtyPlaceholder: "Ex: UTI, Ambulatório, Domiciliar",
    areas: ["UTI", "Ambulatório", "Atendimento Domiciliar", "Centro Cirúrgico", "Pediatria", "Psiquiatria"],
  },
  "Aux. de Enfermagem": {
    councilLabel: "COREN-AUX", councilFull: "Conselho Regional de Enfermagem — Auxiliar", councilPlaceholder: "SP-123456-AUX",
    docFrentLabel: "COREN Auxiliar — frente", specialtyLabel: "Área de Atuação", specialtyPlaceholder: "Ex: Domiciliar, Clínica Geral",
    areas: ["Atendimento Domiciliar", "Clínica Geral", "Cuidados Básicos"],
  },
  "Saúde Ocupacional": {
    councilLabel: "CRM / CFO / CREA", councilFull: "Conselho Profissional da Área", councilPlaceholder: "Número do registro",
    docFrentLabel: "Registro profissional — frente", specialtyLabel: "Área de Atuação", specialtyPlaceholder: "Ex: Medicina do Trabalho, Ergonomia",
    areas: ["Medicina do Trabalho", "Enfermagem do Trabalho", "Segurança do Trabalho", "Ergonomia", "Higiene Ocupacional"],
  },
  "Acupuntura": {
    councilLabel: "CRM / COFFITO", councilFull: "Conselho Profissional (Médico, Fisioterapeuta, etc.)", councilPlaceholder: "Número do registro",
    docFrentLabel: "Registro — frente", specialtyLabel: "Técnica Praticada", specialtyPlaceholder: "Ex: Acupuntura Chinesa, Auriculoterapia",
    areas: ["Acupuntura Chinesa", "Auriculoterapia", "Eletroacupuntura", "Acupuntura Sistêmica", "Moxibustão"],
  },
  "Medicina Integrativa": {
    councilLabel: "CRM", councilFull: "Conselho Regional de Medicina", councilPlaceholder: "123456",
    docFrentLabel: "CRM — frente", specialtyLabel: "Modalidades Praticadas", specialtyPlaceholder: "Ex: Ayurveda, Fitoterapia, Homeopatia",
    areas: ["Ayurveda", "Fitoterapia", "Homeopatia", "Medicina Chinesa", "Naturopatia", "Ozonioterapia", "Terapia Neural"],
  },
  "Jardineiros & Cultivo": {
    councilLabel: "CREA / CFB", councilFull: "Conselho de Registro Profissional", councilPlaceholder: "Número do registro (se houver)",
    docFrentLabel: "Registro — frente (se houver)", specialtyLabel: "Especialidade em Cultivo", specialtyPlaceholder: "Ex: Cultivo Indoor, Hidroponia, Cannabis",
    areas: ["Cultivo Indoor", "Cultivo Outdoor", "Hidroponia", "Aeroponia", "Cannabis Medicinal", "Botânica Aplicada"],
  },
  "Cuidadores de Idosos": {
    councilLabel: "—", councilFull: "Sem conselho obrigatório", councilPlaceholder: "N/A",
    docFrentLabel: "Documento de identidade", specialtyLabel: "Tipo de Cuidado", specialtyPlaceholder: "Ex: Alzheimer, Parkinson, Cuidados Paliativos",
    areas: ["Alzheimer", "Parkinson", "Cuidados Paliativos", "Reabilitação", "Cuidados Gerais", "Demências"],
  },
};

export const categories = Object.keys(COUNCIL_CONFIG);