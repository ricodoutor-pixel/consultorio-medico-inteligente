// Segurança dos exames digitais (triagem automatizada) — 02/12/2026.
// Vale para os 5 exames do exam-analyzer. Regras do Dr. Edilson:
// - achados descritos como "possível" / "sugestivo de", nunca como diagnóstico;
// - nunca "perigoso": usar "recomenda-se avaliação médica";
// - todo resultado termina com TRIAGE_DISCLAIMER;
// - amostra de baixa qualidade => "amostra insuficiente, repita o exame", sem achados.

export const TRIAGE_DISCLAIMER = "Triagem automatizada. Não substitui avaliação médica.";
export const INSUFFICIENT_SAMPLE_TEXT = "Amostra insuficiente, repita o exame.";
export const MEDICAL_REVIEW_TEXT = "Recomenda-se avaliação médica.";

/** Regras acrescentadas ao prompt de todos os exames. */
export const TRIAGE_PROMPT_RULES = `
REGRAS OBRIGATÓRIAS DE SEGURANÇA (triagem automatizada, não é diagnóstico):
- Descreva achados SEMPRE como possibilidade: use "possível", "sugestivo de", "pode indicar". Nunca afirme diagnóstico, nunca use "diagnóstico de", "confirma", "comprova" ou "compatível com" como certeza.
- Nunca use as palavras "perigoso", "perigosa", "grave" ou "urgente". Quando houver alteração relevante, escreva "Recomenda-se avaliação médica." e marque "needsMedicalReview": true.
- Se a amostra tiver baixa qualidade ou não for o que o exame espera (silêncio, ruído, chiado eletrônico, tom sintético/artificial, voz falando, música, imagem que não é uma tira reagente real, foto borrada, valores impossíveis), NÃO descreva achados: responda "insufficientSample": true.
- Inclua no JSON os campos "insufficientSample" (true/false) e "needsMedicalReview" (true/false) além dos já pedidos.
- Na fala da Enfª Brisa, não dê diagnóstico; explique que é uma triagem e oriente avaliação médica quando houver alteração.`;

type ExamResult = {
  diagnosis?: unknown;
  findings?: unknown;
  isDangerous?: unknown;
  needsMedicalReview?: unknown;
  insufficientSample?: unknown;
  brisaSpeech?: unknown;
  [k: string]: unknown;
};

export type SafeExamResult = {
  diagnosis: string;
  findings: string[];
  /** Mantido para as telas atuais (cor de destaque); significa "recomenda-se avaliação médica". */
  isDangerous: boolean;
  needsMedicalReview: boolean;
  insufficientSample: boolean;
  brisaSpeech: string;
  disclaimer: string;
  [k: string]: unknown;
};

const REPLACEMENTS: [RegExp, string][] = [
  // "perigoso" e parentes => avaliação médica
  // ("é" acentuado não é caractere de palavra no \b do JS, por isso o grupo não começa com \b)
  [/((?:é|está|esta|parece|pode ser|seria)\s+)?(?:muito\s+)?\bperigos[oa]s?\b/gi, "requer atenção (recomenda-se avaliação médica)"],
  // "grave" sozinho não é trocado: nos exames de ausculta significa som de tom baixo.
  [/\b(risco|situação|situacao|quadro|alteração|alteracao)\s+grave\b/gi, "$1 que requer avaliação médica"],
  [/\burgente\b/gi, "prioritário"],
  // afirmação diagnóstica => possibilidade
  [/\bdiagn[oó]stico\s+(confirmado\s+)?de\b/gi, "possível"],
  [/\b(confirma|comprova|evidencia)(m)?\b/gi, "pode sugerir"],
  [/\bcompat[ií]ve(l|is)\s+com\b/gi, "sugestivo de"],
  [/\bindica(m)?\s+(claramente\s+)?/gi, "pode indicar "],
  [/\b(o paciente|você)\s+tem\b/gi, "$1 pode ter"],
  [/\bfortemente sugestivo\b/gi, "sugestivo"],
];

const HEDGE = /\b(poss[ií]ve(l|is)|possivelmente|sugestiv[oa]s?|suger(e|em|indo)|pode(m)?\s+(indicar|sugerir|ter|estar)|provável|eventual)\b/i;

export function softenClinicalText(text: string): string {
  let out = String(text ?? "");
  for (const [re, rep] of REPLACEMENTS) out = out.replace(re, rep);
  return out.replace(/\s{2,}/g, " ").trim();
}

function withDisclaimer(text: string): string {
  const t = text.trim().replace(new RegExp(`\\s*${TRIAGE_DISCLAIMER.replace(/\./g, "\\.")}\\s*$`), "");
  return `${t}${t && !/[.!?]$/.test(t) ? "." : ""} ${TRIAGE_DISCLAIMER}`.trim();
}

export function insufficientSampleResult(brisaHint = "repita o exame em local silencioso, seguindo as instruções da tela."): SafeExamResult {
  return {
    diagnosis: withDisclaimer(INSUFFICIENT_SAMPLE_TEXT),
    findings: [],
    isDangerous: false,
    needsMedicalReview: false,
    insufficientSample: true,
    brisaSpeech: withDisclaimer(`Olá, aqui é a Enfª Brisa. A amostra não ficou boa o suficiente para analisar com segurança. Por favor, ${brisaHint}`),
    disclaimer: TRIAGE_DISCLAIMER,
  };
}

/** Aplica as regras de segurança a qualquer resposta de exame (da IA ou de reserva). */
export function applyExamTriageSafety(raw: ExamResult | null | undefined, opts: { brisaHint?: string } = {}): SafeExamResult {
  if (!raw || typeof raw !== "object" || raw.insufficientSample === true) {
    return insufficientSampleResult(opts.brisaHint);
  }
  const findingsRaw = Array.isArray(raw.findings) ? raw.findings : [];
  const findings = findingsRaw
    // a IA às vezes copia a etiqueta do modelo ("Achado 1: ...")
    .map((f) => softenClinicalText(String(f ?? "").replace(/^\s*achado\s*\d*\s*[:\-–]\s*/i, "")))
    .filter(Boolean)
    .map((f) => (HEDGE.test(f) ? f : `Possível: ${f.charAt(0).toLowerCase()}${f.slice(1)}`));

  let diagnosis = softenClinicalText(
    String(raw.diagnosis ?? "").replace(/^\s*(<[^>]*>|resumo da triagem\s*[:,\-–]?)\s*/i, ""),
  );
  if (!diagnosis) return insufficientSampleResult(opts.brisaHint);
  if (!HEDGE.test(diagnosis)) diagnosis = `Achado possível (triagem): ${diagnosis}`;

  const needsMedicalReview = raw.needsMedicalReview === true || raw.isDangerous === true;
  let brisaSpeech = softenClinicalText(String(raw.brisaSpeech ?? ""));
  if (needsMedicalReview && !/avalia[cç][aã]o m[eé]dica/i.test(diagnosis)) diagnosis = `${diagnosis} ${MEDICAL_REVIEW_TEXT}`;
  if (needsMedicalReview && !/avalia[cç][aã]o m[eé]dica/i.test(brisaSpeech)) brisaSpeech = `${brisaSpeech} ${MEDICAL_REVIEW_TEXT}`;

  const { diagnosis: _d, findings: _f, brisaSpeech: _b, isDangerous: _i, needsMedicalReview: _n, insufficientSample: _s, ...rest } = raw;
  return {
    ...rest,
    diagnosis: withDisclaimer(diagnosis),
    findings,
    isDangerous: needsMedicalReview,
    needsMedicalReview,
    insufficientSample: false,
    brisaSpeech: withDisclaimer(brisaSpeech || "Olá, aqui é a Enfª Brisa. Analisei sua amostra."),
    disclaimer: TRIAGE_DISCLAIMER,
  };
}
