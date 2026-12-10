import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const notify = vi.hoisted(() => vi.fn(async () => true));
vi.mock("../../supabase/functions/_shared/payment-notify", () => ({ notifyRecipientOnce: notify }));

import { buildAdminNotice, checkoutClinicBooking, settleClinicPayment } from "../../supabase/functions/_shared/clinic-booking";

const ID = "11111111-2222-3333-4444-555555555555";
const booking = (over = {}) => ({
  id: ID, code: "ABCD1234", patient_id: "p1", patient_name: "Maria Silva", patient_whatsapp: "11999998888",
  service_name: "Holter 24h", kind: "exame", amount: 175, scheduled_at: "2026-12-14T13:00:00Z", status: "pending_payment",
  payment_id: null, qr_code: null, qr_code_base64: null, created_at: new Date().toISOString(),
  partner_clinics: { name: "1Cor", address: "Av. X, 616", city: "Barueri", state: "SP" }, ...over,
});

/** Banco falso: responde a leitura com a linha e grava as atualizações, respeitando o filtro de situação. */
function fakeDb(row: any, conflictOnPaid = false) {
  const updates: any[] = [];
  const inserts: any[] = [];
  const from = (table: string) => ({
    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row, error: null }) }) }),
    insert: async (v: any) => { inserts.push({ table, ...v }); return { error: null }; },
    update: (v: any) => {
      const apply = (allowed?: string[]) => {
        if (conflictOnPaid && v.status === "paid") return { data: null, error: { code: "23505" } };
        if (allowed && !allowed.includes(row.status)) return { data: [], error: null };
        updates.push(v); Object.assign(row, v);
        return { data: [{ id: row.id }], error: null };
      };
      return { eq: () => ({
        in: (_c: string, allowed: string[]) => ({ select: async () => apply(allowed) }),
        then: (ok: any) => Promise.resolve(apply()).then(ok),
      }) };
    },
  });
  return { db: { from }, updates, inserts };
}
const paid = (over = {}) => ({ id: 99, status: "approved", transaction_amount: 175, external_reference: `clinic_booking:${ID}`, ...over });

beforeEach(() => {
  notify.mockClear();
  vi.stubGlobal("Deno", { env: { get: () => undefined } });
});

describe("pagamento da rede presencial", () => {
  it("confirma uma vez só e avisa administrador e paciente", async () => {
    const { db, updates } = fakeDb(booking());
    expect(await settleClinicPayment(db, paid())).toBe("paid");
    expect(await settleClinicPayment(db, paid())).toBe("already_processed");
    expect(updates).toHaveLength(1);
    expect(notify).toHaveBeenCalledTimes(2);
  });

  it("valor menor não confirma", async () => {
    const { db, updates, inserts } = fakeDb(booking());
    expect(await settleClinicPayment(db, paid({ transaction_amount: 1 }))).toBe("amount_mismatch");
    expect(updates).toHaveLength(0);
    expect(inserts[0].action).toBe("payment_blocked_amount_mismatch");
  });

  it("pagamento pendente não confirma", async () => {
    const { db, updates } = fakeDb(booking());
    expect(await settleClinicPayment(db, paid({ status: "pending" }))).toBe("waiting");
    expect(updates).toHaveLength(0);
  });

  it("pago depois de o horário ser ocupado vira alerta, sem confirmar ao paciente", async () => {
    const row = booking({ status: "cancelled" });
    const { db } = fakeDb(row, true);
    expect(await settleClinicPayment(db, paid())).toBe("paid_conflict");
    expect(row.status).toBe("paid_conflict");
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("não entrega o Pix a outro usuário", async () => {
    const { db } = fakeDb(booking());
    const r = await checkoutClinicBooking(db, { bookingId: ID, userId: "outro", token: "t", supabaseUrl: "u" });
    expect(r.status).toBe(404);
  });

  it("reserva de consulta sem CRM não gera cobrança", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const { db } = fakeDb(booking({ status: "reserved", kind: "consulta" }));
    const r = await checkoutClinicBooking(db, { bookingId: ID, userId: "p1", token: "t", supabaseUrl: "u" });
    expect(r.body.reserved).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("o aviso no WhatsApp não traz o nome do exame", () => {
    const text = buildAdminNotice(booking(), "paid");
    expect(text).not.toContain("Holter");
    expect(text).toContain("14/12/2026");
    expect(text).toContain("R$ 175,00");
  });

  it("o webhook trata a clínica antes da fila de telemedicina", () => {
    const w = readFileSync("supabase/functions/mercadopago-webhook/index.ts", "utf8");
    expect(w.indexOf("settleClinicPayment(supabase")).toBeGreaterThan(0);
    expect(w.indexOf("settleClinicPayment(supabase")).toBeLessThan(w.indexOf("consultation-offer"));
  });
});
