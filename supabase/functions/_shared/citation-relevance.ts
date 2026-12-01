/**
 * Temas clínicos: [termo na pergunta, termo exigido no título/resumo do artigo].
 * Cada tema citado na pergunta precisa aparecer no artigo.
 */
const TOPICS: Array<[RegExp, RegExp]> = [
  [/\bcbd\b|canabidiol|cannabidiol/i, /\bcbd\b|canabidiol|cannabidiol|cannabinoid|canabinoide/i],
  [/cannabis|maconha|canab|cannab|\bthc\b|tetrahidro|tetrahydro|\bcbg\b/i, /cannab|canab|\bthc\b|\bcbd\b|marijuana|marihuana|dronabinol|nabilone|nabiximols|tetrahydrocannabinol/i],
  [/ansiedade|anxiety|p[aâ]nico/i, /ansiedade|anxiety|anxious|anxiolytic|panic/i],
  [/ins[oô]nia|insomnia|\bsono\b|dormir|sleep/i, /insomnia|sleep|ins[oô]nia|\bsono\b/i],
  [/epileps|convuls/i, /epilep|seizure|convuls/i],
  [/autis|\btea\b/i, /autis/i],
  [/\bdor\b|fibromialgi|pain/i, /pain|analges|fibromyalg|\bdor\b/i],
  [/parkinson/i, /parkinson/i],
  [/alzheimer|dem[eê]nci/i, /alzheimer|dementia/i],
  [/c[aâ]ncer|oncolog|quimioterap/i, /cancer|tumou?r|oncolog|chemotherap|neoplas/i],
  [/enxaqueca|migr[aâ]n/i, /migraine|headache/i],
  [/depress/i, /depress/i],
  [/artrit|artros/i, /arthrit|osteoarthr/i],
  [/esclerose m[uú]ltipla/i, /multiple sclerosis/i],
  [/tdah|\badhd\b/i, /adhd|attention.deficit/i],
  [/endometrios/i, /endometrios/i],
  [/glaucoma/i, /glaucoma/i],
  [/n[aá]usea|v[oô]mito/i, /nausea|vomit|emesis/i],
  [/apetite|caquexi/i, /appetite|cachexi/i],
  [/\bavc\b|derrame/i, /stroke/i],
  [/diabet/i, /diabet/i],
];

/** Conservative topic gate: metadata existence alone is not clinical relevance. */
export function matchesCitationTopic(article: { title: string; abstract: string }, question: string): boolean {
  const content = `${article.title} ${article.abstract}`;
  return TOPICS.every(([asked, required]) => !asked.test(question) || required.test(content));
}

export function requestsRandomizedTrial(question: string): boolean {
  return /randomiz|randomis|aleatoriz|\brct\b/i.test(question);
}

export function matchesRequestedEvidence(article: { title: string; abstract: string; publicationTypes?: string[] }, question: string): boolean {
  if (!matchesCitationTopic(article, question)) return false;
  // Do not infer an RCT from a generic "clinical trial" or a review mentioning RCTs.
  return !requestsRandomizedTrial(question) || (article.publicationTypes || []).some(type => /^randomi[sz]ed controlled trial$/i.test(type));
}