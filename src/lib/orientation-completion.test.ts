import { describe, expect, it } from "vitest";
import { canGenerateOrientationReport, canExportOrientationReport, shouldFollowOrientationMessages } from "../../supabase/functions/_shared/orientation-completion";

describe("encerramento da orientação", () => {
  it("não gera relatório antes do encerramento", () => {
    for (const state of ["none", "ready", "active", "paused", "awaiting_payment", "triage"]) {
      expect(canGenerateOrientationReport(state)).toBe(false);
    }
    expect(canGenerateOrientationReport("completed")).toBe(true);
    expect(canGenerateOrientationReport("expired")).toBe(true);
  });
  it("oferece avaliação antes de liberar PDF", () => {
    expect(canExportOrientationReport(true, false, true)).toBe(false);
    expect(canExportOrientationReport(false, true, true)).toBe(false);
    expect(canExportOrientationReport(true, true, false)).toBe(false);
    expect(canExportOrientationReport(true, true, true)).toBe(true);
  });
  it("preserva leitura anterior mesmo quando chega resposta", () => {
    expect(shouldFollowOrientationMessages(false, false)).toBe(false);
    expect(shouldFollowOrientationMessages(true, false)).toBe(true);
    expect(shouldFollowOrientationMessages(false, true)).toBe(true);
  });
});