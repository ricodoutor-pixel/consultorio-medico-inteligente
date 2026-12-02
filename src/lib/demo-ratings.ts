// Avaliações de demonstração (02/12/2026), guardadas sem apagar, por decisão do Dr. Edilson.
// Nenhuma veio de paciente real: por isso NÃO vão para a página pública nem para os dados
// estruturados do Google (aggregateRating/review). Avaliações reais vêm só do banco
// (doctor_public_ratings: consultas pagas avaliadas pelo próprio paciente, a partir de 5 notas).
// Quando chegarem avaliações reais, o Dr. Edilson decide o que fazer com estas.

export interface DemoRating {
  isDemo: true;
  /** Onde estava publicada antes de ser marcada. */
  origem: string;
  ratingValue: string;
  reviewCount?: string;
  author?: string;
  reviewBody?: string;
}

export const DEMO_RATINGS: readonly DemoRating[] = [
  { isDemo: true, origem: "index.html (MedicalOrganization.aggregateRating)", ratingValue: "4.9", reviewCount: "1280" },
  { isDemo: true, origem: "src/lib/schema-org.ts (organização.aggregateRating)", ratingValue: "4.9", reviewCount: "3200" },
  { isDemo: true, origem: "src/lib/schema-org.ts (MedicalBusiness.aggregateRating)", ratingValue: "4.9", reviewCount: "3200" },
  { isDemo: true, origem: "src/pages/TratamentoDorCronica.tsx (aggregateRating)", ratingValue: "4.9", reviewCount: "3200" },
  { isDemo: true, origem: "src/pages/TratamentoAnsiedadeSaudeMental.tsx (aggregateRating)", ratingValue: "4.9", reviewCount: "3200" },
  {
    isDemo: true,
    origem: "src/lib/schema-org.ts (organização.review)",
    ratingValue: "5",
    author: "Mariana S.",
    reviewBody: "Atendimento humano e rápido em São Paulo. Recebi a prescrição ANVISA no mesmo dia pela telemedicina.",
  },
  {
    isDemo: true,
    origem: "src/lib/schema-org.ts (organização.review)",
    ratingValue: "5",
    author: "Carlos R.",
    reviewBody: "Melhor plataforma de cannabis medicinal do Brasil. Equipe especialista e suporte 24/7 pela Brisa IA.",
  },
  { isDemo: true, origem: "src/pages/Agendamento.tsx (nota 5.0 exibida quando o médico não tinha avaliações)", ratingValue: "5.0" },
];
