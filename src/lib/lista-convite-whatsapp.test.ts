import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("Convite da lista de 15/12/2026", () => {
  it("texto neutro, sem Dr(a)., sem Dr. Edilson, com SAIR e assinatura da Brisa, no máximo 6 linhas", async () => {
    const mod = await import("../../scripts/agent_lista_convite_whatsapp.mjs");
    const text: string = mod.INVITE_TEXT;
    expect(text.startsWith("Olá! Tudo bem?")).toBe(true);
    expect(text).toContain("Se não quiser receber, responda SAIR.");
    expect(text).toContain("Enfª Brisa, assistente virtual · Planta y Raiz");
    expect(text).not.toMatch(/\bDr\(a\)|\bDra?\.|Edilson|taxa zero/i);
    expect(text.split("\n").length).toBeLessThanOrEqual(6);
    expect(mod.CADENCE_MS).toBeGreaterThanOrEqual(15 * 60 * 1000);
  });
  it("só envia de segunda a sábado, das 9h às 19h de Brasília", async () => {
    const { isInviteWindow } = await import("../../scripts/agent_lista_convite_whatsapp.mjs");
    expect(isInviteWindow(new Date("2026-12-15T12:00:00Z"))).toBe(true); // terça 09:00
    expect(isInviteWindow(new Date("2026-12-15T11:59:00Z"))).toBe(false); // terça 08:59
    expect(isInviteWindow(new Date("2026-12-15T22:00:00Z"))).toBe(false); // terça 19:00
    expect(isInviteWindow(new Date("2026-12-20T15:00:00Z"))).toBe(false); // domingo
  });
  it("lê a lista de saída do banco antes de cada envio e não guarda números no repositório", () => {
    const src = fs.readFileSync("scripts/agent_lista_convite_whatsapp.mjs", "utf8");
    expect(src).toContain("whatsapp_optouts");
    expect(src).toContain("preSendGuard");
    expect(src).not.toMatch(/\b55\d{10,11}\b/);
  });
});
