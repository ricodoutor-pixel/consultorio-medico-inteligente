import { describe, expect, it, vi } from "vitest";
import { hasPaidOrientationSession, insertOrientationSessionOnce } from "../../supabase/functions/_shared/orientation-session";
const room = { user_id: "patient", external_reference: "orientacao_tecnica:patient:attempt", mp_payment_id: "194394535936" };
const order = { ...room, status: "approved", amount: 30 };
describe("sala da Orientação e pagamento", () => {
  it("recusa sala sem pagamento aprovado", () => {
    expect(hasPaidOrientationSession(null, room)).toBe(false);
    expect(hasPaidOrientationSession({ ...order, status: "pending" }, room)).toBe(false);
    expect(hasPaidOrientationSession(order, room)).toBe(true);
  });
  it("não reutiliza o Pix de outra orientação ou paciente", () => {
    expect(hasPaidOrientationSession({ ...order, external_reference: "other" }, room)).toBe(false);
    expect(hasPaidOrientationSession({ ...order, user_id: "other" }, room)).toBe(false);
    expect(hasPaidOrientationSession({ ...order, mp_payment_id: "old" }, room)).toBe(false);
    expect(hasPaidOrientationSession({ ...order, amount: 1 }, room)).toBe(false);
  });
  it("notificação repetida mantém a sala concluída e o horário original", async () => {
    let stored: Record<string, unknown> = { ...room, status: "completed", started_at: "2026-12-01T05:04:08Z" };
    const upsert = vi.fn(async (row, options) => {
      if (stored.external_reference !== row.external_reference || !options.ignoreDuplicates) stored = row;
      return { error: null };
    });
    await insertOrientationSessionOnce({ from: () => ({ upsert }) }, { ...room, status: "ready", started_at: null });
    expect(upsert).toHaveBeenCalledWith(expect.any(Object), { onConflict: "external_reference", ignoreDuplicates: true });
    expect(stored.status).toBe("completed");
    expect(stored.started_at).toBe("2026-12-01T05:04:08Z");
  });
});
