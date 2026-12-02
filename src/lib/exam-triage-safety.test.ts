import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  applyExamTriageSafety,
  insufficientSampleResult,
  softenClinicalText,
  TRIAGE_DISCLAIMER,
} from "../../supabase/functions/_shared/exam-triage-safety";

const EXAMS = ["analyze-activity-cardio", "analyze-heart-sound", "analyze-lung-sound", "analyze-tremor", "analyze-urine-dipstick"];

describe("segurança dos exames digitais (triagem)", () => {
  it("nunca usa 'perigoso' e troca por avaliação médica", () => {
    const r = applyExamTriageSafety({
      diagnosis: "Tremor perigoso, compatível com Parkinson.",
      findings: ["Frequência de 5,2 Hz"],
      isDangerous: true,
      brisaSpeech: "Isso é perigoso, procure ajuda.",
    });
    const all = JSON.stringify(r);
    expect(all).not.toMatch(/perigos/i);
    expect(r.diagnosis).toMatch(/sugestivo de Parkinson/);
    expect(r.diagnosis).toMatch(/Recomenda-se avaliação médica|recomenda-se avaliação médica/);
    expect(r.needsMedicalReview).toBe(true);
    expect(r.findings[0]).toMatch(/^Possível:/);
  });

  it("todo resultado termina com o aviso de triagem", () => {
    const r = applyExamTriageSafety({ diagnosis: "Ritmo possivelmente regular", findings: [], brisaSpeech: "Olá" });
    expect(r.diagnosis.endsWith(TRIAGE_DISCLAIMER)).toBe(true);
    expect(r.brisaSpeech.endsWith(TRIAGE_DISCLAIMER)).toBe(true);
    expect(r.disclaimer).toBe(TRIAGE_DISCLAIMER);
    // não duplica o aviso
    const again = applyExamTriageSafety(r);
    expect(again.diagnosis.split(TRIAGE_DISCLAIMER).length).toBe(2);
  });

  it("amostra ruim ou resposta ilegível vira 'amostra insuficiente', sem achados", () => {
    for (const raw of [{ insufficientSample: true, diagnosis: "sibilos" }, null, { diagnosis: "" }]) {
      const r = applyExamTriageSafety(raw as never);
      expect(r.insufficientSample).toBe(true);
      expect(r.findings).toEqual([]);
      expect(r.diagnosis).toMatch(/^Amostra insuficiente, repita o exame\./);
      expect(r.diagnosis.endsWith(TRIAGE_DISCLAIMER)).toBe(true);
    }
    expect(insufficientSampleResult().isDangerous).toBe(false);
  });

  it("não troca 'grave' de som grave (acústica)", () => {
    expect(softenClinicalText("murmúrio suave e grave nas bases")).toBe("murmúrio suave e grave nas bases");
    expect(softenClinicalText("quadro grave")).toBe("quadro que requer avaliação médica");
  });

  it("os 5 exames aplicam a camada e as regras no prompt", () => {
    for (const f of EXAMS) {
      const src = readFileSync(`supabase/functions/${f}/handler.ts`, "utf8");
      expect(src).toContain("applyExamTriageSafety(parsedResponse");
      expect(src).toContain("${TRIAGE_PROMPT_RULES}");
      expect(src).not.toMatch(/"isDangerous": true ou false/);
    }
  });
});

describe("limpeza de etiquetas copiadas pela IA", () => {
  it("remove 'Achado 1:' e 'Resumo da triagem'", () => {
    const r = applyExamTriageSafety({
      diagnosis: "Resumo da triagem sugerindo treino moderado.",
      findings: ["Achado 1: Gasto calórico sugere bom consumo", "Achado 2 - ritmo constante"],
      brisaSpeech: "Olá",
    });
    expect(r.diagnosis.startsWith("sugerindo treino moderado")).toBe(true);
    expect(r.findings[0]).toBe("Gasto calórico sugere bom consumo");
    expect(r.findings[1]).toBe("Possível: ritmo constante");
  });
});
