import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke: vi.fn() } } }));

import { speechParts } from "./brisa-human-voice";

describe("speechParts", () => {
  it("uma resposta normal vira um único áudio (economiza a cota da voz)", () => {
    const text = "O eletrocardiograma custa 75 reais. Posso te passar o link para agendar, ou o senhor quer que eu explique como o exame funciona?";
    expect(speechParts(text)).toEqual([text]);
  });

  it("não fala nada para texto vazio", () => {
    expect(speechParts("   ")).toEqual([]);
  });

  it("texto muito longo é dividido só em frases inteiras", () => {
    const s = "Esta é uma frase de tamanho médio para o teste da voz. ";
    const text = s.repeat(20).trim();
    const parts = speechParts(text);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.join(" ")).toBe(text);
    for (const p of parts) {
      expect(p.length).toBeLessThanOrEqual(600);
      expect(p).toMatch(/[.!?…]$/);
    }
  });
});

describe("speechParts: começo rápido", () => {
  it("resposta longa separa a primeira frase para a voz começar logo", () => {
    const text = "Entendi o que você contou. " + "Vou te explicar com calma como funciona o atendimento e quais são os próximos passos possíveis. ".repeat(3);
    const parts = speechParts(text.trim());
    expect(parts[0]).toBe("Entendi o que você contou.");
    expect(parts.join(" ")).toBe(text.trim().replace(/\s+/g, " "));
  });
});
