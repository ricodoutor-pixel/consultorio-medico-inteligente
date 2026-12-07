import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PUBLIC_PROFESSIONALS } from "../../supabase/functions/_shared/vitrine-doctors";

// Robô do WhatsApp (VPS): só cita profissionais aprovados e visíveis, com o link do cartão (03/12/2026).
const src = readFileSync("scripts/agent_evolution_brisa_live_responder.mjs", "utf8");
const mapText = src.slice(src.indexOf("const DOCTOR_ADS_MAP = ["), src.indexOf("\n];", src.indexOf("const DOCTOR_ADS_MAP = [")));
const entries = [...mapText.matchAll(/id: '([^']+)',\s*name: '([^']+)',[\s\S]*?keywords: \[([^\]]*)\]/g)].map((m) => ({
  id: m[1],
  name: m[2].replace(/\\'/g, "'"),
  keywords: [...m[3].matchAll(/'([^']*)'/g)].map((k) => k[1]),
}));

describe("mapa de profissionais do robô do WhatsApp", () => {
  it("tem exatamente a lista aprovada e visível, com ids de cartão válidos", () => {
    expect(entries.map((e) => e.id).sort()).toEqual(PUBLIC_PROFESSIONALS.map((p) => p.id).sort());
    for (const e of entries) expect(PUBLIC_PROFESSIONALS.find((p) => p.id === e.id)?.name).toBe(e.name);
  });

  it("não cita retirados, pendentes nem nomes trocados", () => {
    expect(mapText).not.toMatch(/Victor Henrique|Victor Fonseca|Frederico|Edna Menta|Verônica Urban|Ana Paula|Olivia|Gustavo Nobre/);
    expect(src).not.toMatch(/#1 VIP/);
  });

  it("tema de saúde nunca aponta para um médico", () => {
    const all = entries.flatMap((e) => e.keywords);
    for (const t of ["ansiedade", "insonia", "insônia", "psiquiatria", "urologia", "pediatria", "ginecologia", "ortopedia", "neurologia", "autismo", "dor cronica", "fibromialgia"]) {
      expect(all, t).not.toContain(t);
    }
  });

  it("a resposta leva o link do cartão", () => {
    expect(src).toContain("https://plantayraiz.com.br/profissionais/${doc.id}");
  });
});
