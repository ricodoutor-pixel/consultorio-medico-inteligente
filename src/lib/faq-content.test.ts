import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { FAQ_GROUPS, faqPageJsonLd, DOCTOR_PREMIUM_PRICE } from "./faq-content";
import { SERVICES } from "./pricing";

const allText = () => JSON.stringify(FAQ_GROUPS).replace(/ /g, " ");

describe("perguntas frequentes", () => {
  it("usa os preços oficiais", () => {
    const t = allText();
    for (const s of [SERVICES.orientacao_tecnica, SERVICES.consulta_chat, SERVICES.consulta_video, SERVICES.retorno_consulta]) {
      expect(t).toContain(`R$ ${s.price}`);
    }
    const plans = readFileSync("supabase/functions/_shared/doctor-plans.ts", "utf8");
    expect(plans).toMatch(new RegExp(`key: "premium"[^\n]*priceBrl: ${DOCTOR_PREMIUM_PRICE}`));
  });

  it("respeita CFM/Anvisa e a identidade da Brisa", () => {
    const t = allText();
    expect(t).not.toMatch(/garantid|cura\b|curar|taxa zero|100% de repasse|antes e depois/i);
    expect(t).toContain("Enfª Brisa, assistente virtual");
    expect(t).toContain("Dra. Suelen Naves Rodrigues (CRM 49354/PR)");
    expect(t).toMatch(/apenas o início do cuidado/);
    expect(t).toMatch(/7%/);
  });

  it("gera FAQPage válido com todas as perguntas", () => {
    const ld = faqPageJsonLd();
    expect(ld["@type"]).toBe("FAQPage");
    expect(ld.mainEntity).toHaveLength(FAQ_GROUPS.reduce((n, g) => n + g.questions.length, 0));
    for (const q of ld.mainEntity) {
      expect(q["@type"]).toBe("Question");
      expect(q.acceptedAnswer.text.length).toBeGreaterThan(20);
    }
  });

  it("llms.txt não anuncia multinível nem chama a Orientação de consulta", () => {
    const llms = readFileSync("public/llms.txt", "utf8");
    expect(llms).not.toMatch(/MLM|gera[cç][oõ]es|25%|#1|superioridade|Lovable/i);
    expect(llms).toMatch(/não é consulta médica/);
  });
});
