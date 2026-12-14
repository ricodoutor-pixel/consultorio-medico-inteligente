// Curadoria da Enfª Brisa (14/12/2026): respostas padrão escritas pela direção e caixa de perguntas.

export const NO_ANSWER_MARKER = "[[SEM_RESPOSTA]]";

export interface CuratedAnswer {
  question: string;
  answer: string;
}

/** Bloco acrescentado ao prompt: as respostas oficiais prevalecem quando a pergunta corresponder. */
export function buildCuratedBlock(answers: CuratedAnswer[]): string {
  const rules = `\n\nQUANDO NÃO SOUBER: se a pessoa perguntar algo sobre a Planta y Raiz (serviços, preços, prazos, regras) que não esteja nestas instruções nem nas respostas oficiais, não invente: responda com o caminho seguro (Orientação Técnica ou equipe humana) e termine a mensagem com ${NO_ANSWER_MARKER}.`;
  if (!answers.length) return rules;
  const list = answers
    .slice(0, 60)
    .map((a, i) => `${i + 1}. Pergunta: ${a.question.trim()}\n   Resposta oficial: ${a.answer.trim()}`)
    .join("\n");
  return `\n\nRESPOSTAS OFICIAIS APROVADAS PELA DIREÇÃO (quando a pergunta corresponder, use esta resposta, com suas palavras e no mesmo sentido; elas prevalecem sobre o restante):\n${list}${rules}`;
}

/** Tira a marca do texto que vai ao paciente e diz se a Brisa sinalizou falta de resposta. */
export function stripNoAnswerMarker(answer: string): { text: string; flagged: boolean } {
  const flagged = answer.includes(NO_ANSWER_MARKER);
  return { text: flagged ? answer.split(NO_ANSWER_MARKER).join("").trim() : answer, flagged };
}

let cache: { at: number; items: CuratedAnswer[] } | null = null;

/** Respostas ativas, com 60 s de memória: a correção da direção vale em até 1 minuto. */
export async function loadCuratedAnswers(sb: { from(t: string): any }, now = Date.now()): Promise<CuratedAnswer[]> {
  if (cache && now - cache.at < 60_000) return cache.items;
  try {
    const { data, error } = await sb.from("brisa_curated_answers").select("question, answer")
      .eq("active", true).order("updated_at", { ascending: false }).limit(60);
    if (error) return cache?.items ?? [];
    cache = { at: now, items: (data ?? []) as CuratedAnswer[] };
    return cache.items;
  } catch {
    return cache?.items ?? [];
  }
}
