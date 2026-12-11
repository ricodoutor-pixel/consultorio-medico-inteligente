import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke: vi.fn() } } }));

import { speechParts } from "./brisa-human-voice";

describe("speechParts", () => {
  it("fala a primeira frase sozinha e junta o resto em trechos curtos de frases inteiras", () => {
    const text = "O eletrocardiograma custa 75 reais. Posso te passar o link para agendar. Ou o senhor quer que eu explique como o exame funciona? Ele é rápido e não dói.";
    const parts = speechParts(text);
    expect(parts[0]).toBe("O eletrocardiograma custa 75 reais.");
    expect(parts.join(" ")).toBe(text);
    for (const p of parts) expect(p.length).toBeLessThanOrEqual(200);
    for (const p of parts) expect(p).toMatch(/[.!?…]$/);
  });

  it("não corta texto curto nem frase sem pontuação", () => {
    expect(speechParts("Olá!")).toEqual(["Olá!"]);
    expect(speechParts("Atividade pausada")).toEqual(["Atividade pausada"]);
    expect(speechParts("   ")).toEqual([]);
  });

  it("divide resposta longa sem ultrapassar o limite do trecho", () => {
    const s = "Esta é uma frase de tamanho médio para o teste da voz. ";
    const parts = speechParts(s.repeat(12));
    expect(parts.length).toBeGreaterThan(3);
    for (const p of parts) expect(p.length).toBeLessThanOrEqual(200);
  });
});
