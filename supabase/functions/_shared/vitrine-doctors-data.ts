// Profissionais APROVADOS no painel do admin e VISÍVEIS na vitrine (gerado em 03/12/2026).
// Fonte: src/data/professionals.ts + src/lib/public-professional-visibility.ts.
// src/lib/vitrine-doctors.test.ts falha se esta lista se separar da vitrine.
import type { PublicProfessional } from "./vitrine-doctors.ts";

export const PUBLIC_PROFESSIONALS_DATA: PublicProfessional[] = [
  { id: "dent-jorge-luiz", name: "Dr. Jorge Luiz de Brito Melo", council: "CRO", areas: ["Dor Orofacial & DTM","Bruxismo","UNIFESP"] },
  { id: "dent-franceane-castanheira", name: "Dra. Franceane Britto Castanheira", council: "CRO", areas: ["Odontologia do Sono","Dor Orofacial & DTM","Ortodontia"] },
  { id: "dent-isabella-araujo", name: "Dra. Isabella Araújo Soares da Silva", council: "CRO", areas: ["Odontologia Hospitalar","Saúde Integrativa"] },
  { id: "med-anderson-mikalauskas", name: "Dr. Anderson Mikalauskas", council: "CRM", areas: ["Clínica Geral","Saúde Integrativa"] },
  { id: "med-amir-hayel-ali", name: "Dr. Amir Hayel Ali", council: "CRM", areas: ["Clínica Geral"] },
  { id: "med-milton-urban", name: "Dr. Milton Dimas Tadeu Urban", council: "CRM", areas: ["Autismo Infantil (TEA)","Cannabis Medicinal"] },
  { id: "med-geisell-torres", name: "Dra. Geisell Martinez Torres", council: "CRM", areas: ["Clínica Geral","Emergências Pediátricas"] },
  { id: "med-edna-marlisia", name: "Dra. Edna Marlisia Bezerra Costa", council: "CRM", areas: ["Infectologia","Clínica Médica"] },
  { id: "med-veronica-silva", name: "Dra. Verônica Christine de Paiva Silva", council: "CRM", areas: ["Medicina de Família","Saúde Integral"] },
  { id: "med-barbara-matos", name: "Dra. Barbara Eliane Matos", council: "CRM", areas: ["Cannabis Medicinal"] },
  { id: "med-geovana-torres", name: "Dra. Geovana Torres Mozaner", council: "CRM", areas: ["Clínica Geral","Medicina Integrativa"] },
  { id: "med-geraldo-abreu", name: "Dr. Geraldo Natividade de Abreu Júnior", council: "CRM", areas: ["Clínica Geral"] },
  { id: "med-alexandre-castro", name: "Dr. Alexandre Ribeiro de Castro", council: "CRM", areas: ["Medicina de Família e Comunidade","Saúde Mental Integrativa"] },
  { id: "med-daniel-kobayashi", name: "Dr. Daniel Kobayashi Colombo", council: "CRM", areas: ["Clínica Geral","Medicina Integrativa"] },
  { id: "med-jose-geraldo", name: "Dr. José Geraldo Barbugli Abbade Filho", council: "CRM", areas: ["Medicina Integrativa"] },
  { id: "med-ana-karoliny", name: "Dra. Ana Karoliny Martins", council: "CRM", areas: ["Cuidado Humanizado"] },
  { id: "med-albert-machado", name: "Dr. Albert Machado Tenorio", council: "CRM", areas: ["Medicina de Família","Cannabis Medicinal","Saúde Integrativa"] },
  { id: "med-sadi-menta", name: "Dr. Sadi Roberto Menta", council: "CRM", areas: ["Autismo"] },
  { id: "med-mariana-alves", name: "Dra. Mariana Alves Rezende", council: "CRM", areas: ["Clínica Geral","Fitoterapia"] },
  { id: "med-breno-boueri", name: "Dr. Breno Boueri Affonso", council: "CRM", areas: ["Cannabis Medicinal"] },
  { id: "med-joao-pedro", name: "Dr. João Pedro Girardello Detoni", council: "CRM", areas: ["Clínica Médica","Dor Crônica"] },
  { id: "med-grace-conceicao", name: "Dra. Grace Adriana Lopes Conceição", council: "CRM", areas: ["Saúde Mental"] },
  { id: "med-raissa-chagas", name: "Dra. Raíssa Ruperto Souza das Chagas", council: "CRM", areas: ["Clínica Geral","Medicina Integrativa","Terapia da Dor"] },
  { id: "med-diego-cartaxo", name: "Dr. Diego Cartaxo Jacome", council: "CRM", areas: ["Clínica Geral","Cannabis Medicinal"] },
  { id: "med-luiz-medina", name: "Prof. Dr. Luiz Roberto Medina dos Santos", council: "CRM", areas: ["Cannabis Medicinal"] },
  { id: "med-julio-sacomori", name: "Dr. Julio Cesar Sacomori", council: "CRM", areas: ["Acupuntura Médica","Cannabis Medicinal","Dor Crônica"] },
  { id: "med-ingrid-chiullo", name: "Dra. Ingrid Chiullo Miranda", council: "CRM", areas: ["Clínica Geral","Cannabis Medicinal","Saúde e Bem-estar"] },
  { id: "med-arthur-barretto", name: "Dr. Arthur de Vasconcelos Paes Barretto", council: "CRMV", areas: ["Medicina Veterinária Integrativa","Cannabis Medicinal","Acupuntura Veterinária"] },
  { id: "med-rafaella-soletti", name: "Dra. Rafaella da Rocha Soletti", council: "CRMV", areas: ["Medicina Veterinária","Cannabis Medicinal","Pequenos Animais"] },
  { id: "med-otavio-bassete", name: "Dr. Otávio Paiva Bassete", council: "CRMV", areas: ["Medicina Veterinária","Medicina Integrativa"] },
  { id: "med-leonardo-magalhaes", name: "Dr. Leonardo Alves de Magalhães", council: "CRMV", areas: ["Medicina Veterinária Integrativa","Pequenos Animais","Acupuntura & Ozonioterapia"] },
  { id: "psi-peterson-tavares", name: "Psic. Peterson Merlugo Tavares", council: "CRP", areas: ["Terapia Cognitivo-Comportamental (TCC)","Terapia Sexual","Saúde Mental"] },
];
