import { describe, expect, it } from "vitest";
import { STANDARD_CONSULTATION_SPLIT } from "../../supabase/functions/send-doctor-welcome-whatsapp/standard-welcome";

describe("repasse de consultas no onboarding médico", () => {
  it("destina 93% ao médico", () => {
    expect(STANDARD_CONSULTATION_SPLIT.doctorPercent).toBe(93);
  });
  it("mantém a taxa da plataforma em 7%", () => {
    expect(STANDARD_CONSULTATION_SPLIT.platformPercent).toBe(7);
  });
});