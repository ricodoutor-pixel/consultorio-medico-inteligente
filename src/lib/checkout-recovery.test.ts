import { describe, expect, it } from "vitest";
import {
  checkoutRecoveryDue,
  checkoutRecoveryMessage,
  isPhoneOptedOut,
  normalizeOptOutJid,
  recordWhatsAppOptins,
  runCheckoutRecovery,
  withinRecoveryWindow,
} from "../../supabase/functions/_shared/checkout-recovery";

const now = new Date("2026-12-04T15:00:00.000Z"); // 12h em Brasília
const minutesAgo = (m: number) => new Date(now.getTime() - m * 60_000).toISOString();

function fakeStore(opts: { orders: any[]; prefs: Record<string, any> }) {
  const upserts: any[] = [];
  const sb = {
    upserts,
    from(table: string) {
      const q: any = {
        _filters: {} as Record<string, unknown>,
        select() { return q; }, eq(k: string, v: unknown) { q._filters[k] = v; return q; },
        not() { return q; }, gte() { return q; }, lte() { return q; }, order() { return q; },
        limit() { return Promise.resolve({ data: opts.orders, error: null }); },
        maybeSingle() { return Promise.resolve({ data: opts.prefs[String(q._filters.phone)] ?? null, error: null }); },
        upsert(row: any) { upserts.push({ table, row }); return Promise.resolve({ error: null }); },
      };
      return q;
    },
  };
  return sb;
}

describe("recuperação do Pix não pago", () => {
  it("só entre 10 e 25 minutos após gerar o Pix (que vale 30)", () => {
    expect(checkoutRecoveryDue(minutesAgo(10), now)).toBe(true);
    expect(checkoutRecoveryDue(minutesAgo(25), now)).toBe(true);
    expect(checkoutRecoveryDue(minutesAgo(9), now)).toBe(false);
    expect(checkoutRecoveryDue(minutesAgo(26), now)).toBe(false);
    expect(checkoutRecoveryDue("invalid", now)).toBe(false);
  });

  it("respeita o horário de Brasília das 08h às 21h", () => {
    expect(withinRecoveryWindow(new Date("2026-12-04T11:00:00.000Z"))).toBe(true);
    expect(withinRecoveryWindow(new Date("2026-12-04T23:59:00.000Z"))).toBe(true);
    expect(withinRecoveryWindow(new Date("2026-12-04T10:59:00.000Z"))).toBe(false);
    expect(withinRecoveryWindow(new Date("2026-12-05T00:00:00.000Z"))).toBe(false);
  });

  it("mensagem com nome, link do pedido e SAIR, sem dados clínicos", () => {
    expect(normalizeOptOutJid("5511999999999:4@s.whatsapp.net")).toBe("5511999999999");
    expect(isPhoneOptedOut("+55 (11) 99999-9999", ["5511999999999@s.whatsapp.net"])).toBe(true);
    const msg = checkoutRecoveryMessage({ name: "MARIA silva", externalReference: "OT-abc123" });
    expect(msg).toContain("Oi, Maria!");
    expect(msg).toContain("Enfª Brisa, assistente virtual");
    expect(msg).toContain("https://www.plantayraiz.com.br/orientacao-tecnica?ref=OT-abc123");
    expect(msg).toContain("Se não quiser receber, responda SAIR.");
    expect(msg).not.toMatch(/diagn[oó]stico|medicamento|posologia|sintoma|dor\b/i);
    expect(checkoutRecoveryMessage({ name: "Paciente" })).toMatch(/^Oi! /);
  });

  const order = (o: Partial<any> = {}) => ({
    id: "o1", external_reference: "OT-1", mp_payment_id: "99", amount: 30,
    patient_whatsapp: "5511999990000", patient_name: "Ana", created_at: minutesAgo(12), ...o,
  });

  it("envia uma vez só a quem autorizou e com Pix ainda pendente", async () => {
    const sent: any[] = [];
    const sb = fakeStore({
      orders: [order(), order({ id: "o2", patient_whatsapp: "5511888880000" }), order({ id: "o3", patient_whatsapp: "5511777770000" })],
      prefs: { "5511999990000": { optin_recovery: true, optin_recovery_at: minutesAgo(12) }, "5511777770000": { optin_recovery: true, optin_recovery_at: minutesAgo(12) } },
    });
    const r = await runCheckoutRecovery({
      sb, now, optOutJids: ["5511777770000@s.whatsapp.net"],
      verifyPayment: async () => "pending",
      notifyOnce: async (i) => { sent.push(i); return true; },
    });
    expect(sent).toHaveLength(1); // o2 sem autorização, o3 pediu SAIR
    expect(sent[0].key).toBe("checkout-recovery:o1");
    expect(r.sent).toBe(1);
  });

  it("não envia se o Pix já foi pago ou se não dá para conferir", async () => {
    const sb = fakeStore({ orders: [order()], prefs: { "5511999990000": { optin_recovery: true, optin_recovery_at: minutesAgo(12) } } });
    const sent: any[] = [];
    const notifyOnce = async (i: any) => { sent.push(i); return true; };
    await runCheckoutRecovery({ sb, now, optOutJids: [], verifyPayment: async () => "approved", notifyOnce });
    const r = await runCheckoutRecovery({ sb, now, optOutJids: [], verifyPayment: async () => "unavailable", notifyOnce });
    expect(sent).toHaveLength(0);
    expect(r.verification_unavailable).toBe(1);
  });

  it("fora do horário não consulta nada", async () => {
    const r = await runCheckoutRecovery({
      sb: fakeStore({ orders: [order()], prefs: {} }), now: new Date("2026-12-05T03:00:00.000Z"), optOutJids: [],
      verifyPayment: async () => "pending", notifyOnce: async () => true,
    });
    expect("skipped_reason" in r ? r.skipped_reason : undefined).toBe("outside_business_window");
  });

  it("grava a autorização só com telefone válido e algo marcado", async () => {
    const sb = fakeStore({ orders: [], prefs: {} });
    expect(await recordWhatsAppOptins(sb, "(11) 99999-0000", {}, now)).toBe(false);
    expect(await recordWhatsAppOptins(sb, "123", { recovery: true }, now)).toBe(false);
    expect(await recordWhatsAppOptins(sb, "+55 11 99999-0000", { recovery: true, appointment: true }, now)).toBe(true);
    expect(sb.upserts[0].row).toEqual({
      phone: "5511999990000", optin_recovery: true, optin_recovery_at: now.toISOString(),
      optin_appointment: true, optin_appointment_at: now.toISOString(),
    });
  });
});
