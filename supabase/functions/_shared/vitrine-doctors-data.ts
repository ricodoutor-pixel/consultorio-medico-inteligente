// Profissionais APROVADOS no painel do admin e VISÍVEIS na vitrine (gerado em 03/12/2026).
// Fonte: src/data/professionals.ts + src/lib/public-professional-visibility.ts.
// src/lib/vitrine-doctors.test.ts falha se esta lista se separar da vitrine.
// registry = números de registro no conselho (sem zeros à esquerda), para conferir cadastros do banco.
import type { PublicProfessional } from "./vitrine-doctors.ts";

export const PUBLIC_PROFESSIONALS_DATA: PublicProfessional[] = [
  { id: "dent-jorge-luiz", name: "Dr. Jorge Luiz de Brito Melo", council: "CRO", registry: ["11867"], areas: ["Dor Orofacial & DTM","Bruxismo","UNIFESP"] },
  { id: "dent-franceane-castanheira", name: "Dra. Franceane Britto Castanheira", council: "CRO", registry: ["25238"], areas: ["Odontologia do Sono","Dor Orofacial & DTM","Ortodontia"] },
  { id: "dent-isabella-araujo", name: "Dra. Isabella Araújo Soares da Silva", council: "CRO", registry: ["11370"], areas: ["Odontologia Hospitalar","Saúde Integrativa"] },
  { id: "med-anderson-mikalauskas", name: "Dr. Anderson Mikalauskas", council: "CRM", registry: ["235755","3709"], areas: ["Clínica Geral","Saúde Integrativa"] },
  { id: "med-amir-hayel-ali", name: "Dr. Amir Hayel Ali", council: "CRM", registry: ["38430","57711"], areas: ["Clínica Geral"] },
  { id: "med-milton-urban", name: "Dr. Milton Dimas Tadeu Urban", council: "CRM", registry: ["58169"], areas: ["Autismo Infantil (TEA)","Cannabis Medicinal"] },
  { id: "med-geisell-torres", name: "Dra. Geisell Martinez Torres", council: "CRM", registry: ["31192"], areas: ["Clínica Geral","Emergências Pediátricas"] },
  { id: "med-edna-marlisia", name: "Dra. Edna Marlisia Bezerra Costa", council: "CRM", registry: ["3227"], areas: ["Infectologia","Clínica Médica"] },
  { id: "med-veronica-silva", name: "Dra. Verônica Christine de Paiva Silva", council: "CRM", registry: ["20984","22902"], areas: ["Medicina de Família","Saúde Integral"] },
  { id: "med-barbara-matos", name: "Dra. Barbara Eliane Matos", council: "CRM", registry: ["12361"], areas: ["Cannabis Medicinal"] },
  { id: "med-geovana-torres", name: "Dra. Geovana Torres Mozaner", council: "CRM", registry: ["98083","247790"], areas: ["Clínica Geral","Medicina Integrativa"] },
  { id: "med-geraldo-abreu", name: "Dr. Geraldo Natividade de Abreu Júnior", council: "CRM", registry: ["119072"], areas: ["Clínica Geral"] },
  { id: "med-alexandre-castro", name: "Dr. Alexandre Ribeiro de Castro", council: "CRM", registry: ["17099"], areas: ["Medicina de Família e Comunidade","Saúde Mental Integrativa"] },
  { id: "med-daniel-kobayashi", name: "Dr. Daniel Kobayashi Colombo", council: "CRM", registry: ["5460","10346"], areas: ["Clínica Geral","Medicina Integrativa"] },
  { id: "med-jose-geraldo", name: "Dr. José Geraldo Barbugli Abbade Filho", council: "CRM", registry: ["32584"], areas: ["Medicina Integrativa"] },
  { id: "med-ana-karoliny", name: "Dra. Ana Karoliny Martins", council: "CRM", registry: ["13942"], areas: ["Cuidado Humanizado"] },
  { id: "med-albert-machado", name: "Dr. Albert Machado Tenorio", council: "CRM", registry: ["16118"] /* conta PE (34660) fora da divulgação, 03/12 */, areas: ["Medicina de Família","Cannabis Medicinal","Saúde Integrativa"] },
  { id: "med-sadi-menta", name: "Dr. Sadi Roberto Menta", council: "CRM", registry: ["16301"], areas: ["Autismo"] },
  { id: "med-mariana-alves", name: "Dra. Mariana Alves Rezende", council: "CRM", registry: ["135012"], areas: ["Clínica Geral","Fitoterapia"] },
  { id: "med-breno-boueri", name: "Dr. Breno Boueri Affonso", council: "CRM", registry: ["75492"], areas: ["Cannabis Medicinal"] },
  { id: "med-joao-pedro", name: "Dr. João Pedro Girardello Detoni", council: "CRM", registry: ["42912"], areas: ["Clínica Médica","Dor Crônica"] },
  { id: "med-grace-conceicao", name: "Dra. Grace Adriana Lopes Conceição", council: "CRM", registry: ["190386","10372"], areas: ["Saúde Mental"] },
  { id: "med-raissa-chagas", name: "Dra. Raíssa Ruperto Souza das Chagas", council: "CRM", registry: ["26470"], areas: ["Clínica Geral","Medicina Integrativa","Terapia da Dor"] },
  { id: "med-diego-cartaxo", name: "Dr. Diego Cartaxo Jacome", council: "CRM", registry: ["14828"], areas: ["Clínica Geral","Cannabis Medicinal"] },
  { id: "med-luiz-medina", name: "Prof. Dr. Luiz Roberto Medina dos Santos", council: "CRM", registry: ["11496"], areas: ["Cannabis Medicinal"] },
  { id: "med-julio-sacomori", name: "Dr. Julio Cesar Sacomori", council: "CRM", registry: ["44830"], areas: ["Acupuntura Médica","Cannabis Medicinal","Dor Crônica"] },
  { id: "med-ingrid-chiullo", name: "Dra. Ingrid Chiullo Miranda", council: "CRM", registry: ["216629"], areas: ["Clínica Geral","Cannabis Medicinal","Saúde e Bem-estar"] },
  { id: "med-arthur-barretto", name: "Dr. Arthur de Vasconcelos Paes Barretto", council: "CRMV", registry: ["6871"], areas: ["Medicina Veterinária Integrativa","Cannabis Medicinal","Acupuntura Veterinária"] },
  { id: "med-rafaella-soletti", name: "Dra. Rafaella da Rocha Soletti", council: "CRMV", registry: ["13542"], areas: ["Medicina Veterinária","Cannabis Medicinal","Pequenos Animais"] },
  { id: "med-otavio-bassete", name: "Dr. Otávio Paiva Bassete", council: "CRMV", registry: ["21907"], areas: ["Medicina Veterinária","Medicina Integrativa"] },
  { id: "med-leonardo-magalhaes", name: "Dr. Leonardo Alves de Magalhães", council: "CRMV", registry: ["2281"], areas: ["Medicina Veterinária Integrativa","Pequenos Animais","Acupuntura & Ozonioterapia"] },
  { id: "psi-peterson-tavares", name: "Psic. Peterson Merlugo Tavares", council: "CRP", registry: ["142840"], areas: ["Terapia Cognitivo-Comportamental (TCC)","Terapia Sexual","Saúde Mental"] },
];
