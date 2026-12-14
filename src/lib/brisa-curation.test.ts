import { describe, expect, it } from "vitest";
import { buildCuratedBlock, loadCuratedAnswers, NO_ANSWER_MARKER, stripNoAnswerMarker } from "../../supabase/functions/_shared/brisa-curation";

describe("curadoria da Enfª Brisa", () => {
  it("põe as respostas oficiais no prompt e sempre explica a marca de sem resposta", () => {
    const block = buildCuratedBlock([{ question: "Vocês atendem convênio?", answer: "Não; o atendimento é particular." }]);
    expect(block).toContain("RESPOSTAS OFICIAIS APROVADAS PELA DIREÇÃO");
    expect(block).toContain("Pergunta: Vocês atendem convênio?");
    expect(block).toContain(NO_ANSWER_MARKER);
    expect(buildCuratedBlock([])).toContain(NO_ANSWER_MARKER);
    expect(buildCuratedBlock([])).not.toContain("RESPOSTAS OFICIAIS");
  });

  it("a marca nunca chega ao paciente", () => {
    expect(stripNoAnswerMarker(`Vou verificar com a equipe. ${NO_ANSWER_MARKER}`)).toEqual({ text: "Vou verificar com a equipe.", flagged: true });
    expect(stripNoAnswerMarker("Tudo certo.")).toEqual({ text: "Tudo certo.", flagged: false });
  });

  it("falha do banco não derruba a Brisa", async () => {
    const broken = { from() { throw new Error("offline"); } };
    expect(await loadCuratedAnswers(broken, 1)).toEqual([]);
  });
});
