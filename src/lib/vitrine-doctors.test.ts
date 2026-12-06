import { describe, expect, it } from "vitest";
import { professionals } from "@/data/professionals";
import { isPublicProfessionalVisible } from "@/lib/public-professional-visibility";
import {
  PUBLIC_PHYSICIANS,
  PUBLIC_PROFESSIONALS,
  REFERRAL_FALLBACK,
  enforceProfessionalAllowlist,
  referralPromptBlock,
} from "../../supabase/functions/_shared/vitrine-doctors";

describe("lista de profissionais que robôs, chats e Orientação podem citar", () => {
  it("é igual à vitrine (aprovados e visíveis), sem repetidos", () => {
    const visible = [...new Set(
      professionals
        .filter((p) => isPublicProfessionalVisible({ id: p.id, name: p.name, crm: p.crm }))
        .map((p) => p.name.replace(/\s+/g, " ").trim()),
    )].sort();
    expect(PUBLIC_PROFESSIONALS.map((p) => p.name).sort()).toEqual(visible);
    for (const p of PUBLIC_PROFESSIONALS) expect(isPublicProfessionalVisible({ id: p.id, name: p.name })).toBe(true);
  });

  it("não inclui retirados nem quem aguarda aprovação", () => {
    const names = PUBLIC_PROFESSIONALS.map((p) => p.name).join(" | ");
    for (const n of ["Victor Henrique", "Victor Fonseca", "Ana Paula", "Olivia", "Gustavo Nobre", "Frederico", "Suelen", "Edilson"]) {
      expect(names).not.toContain(n);
    }
  });

  it("remove o médico inventado da Orientação de 01/12 (Dra. Vanessa Genaro) e o link falso", () => {
    const text =
      "Antes de dormir, tente atividades relaxantes.\n\n" +
      "A **Dra. Vanessa Genaro (CRM 134543/SP)** é uma médica que atende insônia. Agende pelo link: https://plantayraiz.com.br/profissionais/26\n\n" +
      "Qualquer dúvida, estou aqui.";
    const out = enforceProfessionalAllowlist(text);
    expect(out.text).not.toMatch(/Genaro|134543|profissionais\/26/);
    expect(out.text).toContain(REFERRAL_FALLBACK);
    expect(out.text).toContain("Antes de dormir");
    expect(out.text).toContain("Qualquer dúvida");
    expect(out.removed.join(" ")).toMatch(/Vanessa Genaro/);
  });

  it("mantém médico aprovado com link válido e a supervisão técnica", () => {
    const p = PUBLIC_PHYSICIANS[0];
    const text = `Você pode agendar com ${p.name}: https://plantayraiz.com.br/profissionais/${p.id}\n\nSupervisão técnica: Dra. Suelen Naves Rodrigues (CRM 49354/PR).`;
    expect(enforceProfessionalAllowlist(text).text).toBe(text);
  });

  it("remove retirado (Dr. Victor) mesmo com nome curto", () => {
    const out = enforceProfessionalAllowlist("Recomendo o Dr. Victor Fonseca, neurologista.");
    expect(out.text).toBe(REFERRAL_FALLBACK);
  });

  it("prompt traz a regra e só a lista; lista vazia proíbe citar médico", () => {
    expect(referralPromptBlock()).toMatch(/NUNCA invente nome/);
    expect(referralPromptBlock()).not.toMatch(/Victor Fonseca|Victor Henrique|Genaro/);
    expect(referralPromptBlock([])).toMatch(/não cite nenhum médico/);
  });
});
