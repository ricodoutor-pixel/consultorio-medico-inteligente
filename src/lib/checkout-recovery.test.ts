import { describe, expect, it } from "vitest";
import {
  checkoutRecoveryDue,
  checkoutRecoveryMessage,
  isPhoneOptedOut,
  normalizeOptOutJid,
  withinRecoveryWindow,
} from "../../supabase/functions/_shared/checkout-recovery";

describe("recuperação neutra do checkout", () => {
  const now = new Date("2026-12-04T15:00:00.000Z");
  const updatedMinutesAgo = (minutes: number) =>
    new Date(now.getTime() - minutes * 60_000).toISOString();

  it("considera pedidos apenas entre 45 e 90 minutos de inatividade", () => {
    expect(checkoutRecoveryDue(updatedMinutesAgo(45), now)).toBe(true);
    expect(checkoutRecoveryDue(updatedMinutesAgo(60), now)).toBe(true);
    expect(checkoutRecoveryDue(updatedMinutesAgo(90), now)).toBe(true);
    expect(checkoutRecoveryDue(updatedMinutesAgo(44), now)).toBe(false);
    expect(checkoutRecoveryDue(updatedMinutesAgo(91), now)).toBe(false);
    expect(checkoutRecoveryDue("invalid", now)).toBe(false);
  });

  it("respeita o horário de Brasília das 08h às 20h", () => {
    expect(withinRecoveryWindow(new Date("2026-12-04T11:00:00.000Z"))).toBe(true);
    expect(withinRecoveryWindow(new Date("2026-12-04T22:59:00.000Z"))).toBe(true);
    expect(withinRecoveryWindow(new Date("2026-12-04T10:59:00.000Z"))).toBe(false);
    expect(withinRecoveryWindow(new Date("2026-12-04T23:00:00.000Z"))).toBe(false);
  });

  it("normaliza a lista de supressão e não inclui dados clínicos no texto", () => {
    expect(normalizeOptOutJid("5511999999999:4@s.whatsapp.net")).toBe("5511999999999");
    expect(isPhoneOptedOut("+55 (11) 99999-9999", ["5511999999999@s.whatsapp.net"])).toBe(true);

    const message = checkoutRecoveryMessage();
    expect(message).toContain("suporte técnico");
    expect(message).toContain("plantayraiz.com.br/suporte");
    expect(message).toContain("responda SAIR");
    expect(message).not.toMatch(/diagn[oó]stico|medicamento|posologia|especialidade/i);
  });
});
