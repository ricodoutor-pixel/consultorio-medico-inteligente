import fs from "node:fs";
import { describe, expect, it } from "vitest";

// Decisão do dono (15/12/2026): coletores de contato pedem só nome e telefone, nunca e-mail.
const COLLECTORS = [
  "src/components/presencial/clinica/ClinicVoiceAgent.tsx",
  "src/components/LeadCaptureModal.tsx",
  "src/components/LeadCaptureForm.tsx",
  "src/pages/EbookLanding.tsx",
  "src/pages/FalarComEspecialista.tsx",
  "src/pages/Contato.tsx",
  "src/pages/saude-verde/SaudeVerdeEmpresas.tsx",
  "src/pages/saude-verde/SaudeVerdeParceiros.tsx",
];

describe("coletores de contato: só nome e telefone", () => {
  for (const file of COLLECTORS) {
    it(`${file} não pede e-mail`, () => {
      const src = fs.readFileSync(file, "utf8");
      expect(src).not.toMatch(/type=["']email["']/);
      expect(src).not.toMatch(/placeholder=["'][^"']*@[^"']*["']/);
    });
  }

  it("a conversa da clínica pede nome e WhatsApp e guarda o consentimento", () => {
    const src = fs.readFileSync("src/components/presencial/clinica/ClinicVoiceAgent.tsx", "utf8");
    expect(src).toContain('type Step = "name" | "whatsapp" | "consent"');
    expect(src).toContain("consentimento");
    expect(src).not.toMatch(/e-mail/i);
  });
});
