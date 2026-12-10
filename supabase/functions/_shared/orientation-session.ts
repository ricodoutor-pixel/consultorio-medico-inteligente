/** An existing paid room must never be reset by a replayed payment notification. */
export async function insertOrientationSessionOnce(
  sb: { from(table: string): { upsert(row: Record<string, unknown>, options: { onConflict: string; ignoreDuplicates: boolean }): unknown } },
  row: Record<string, unknown>,
) {
  return await sb.from("ot_web_sessions").upsert(row, { onConflict: "external_reference", ignoreDuplicates: true });
}
/** Match the stored payment to this patient's exact room, never another order. */
export function hasPaidOrientationSession(
  order: { status: string; user_id: string; external_reference: string; mp_payment_id: string | null; amount: unknown } | null,
  room: { user_id: string; external_reference: string; mp_payment_id: string | null },
) {
  return !!order && ["approved", "completed", "dispatched"].includes(order.status)
    && Number(order.amount) === 30 && !!order.mp_payment_id
    && order.user_id === room.user_id && order.external_reference === room.external_reference
    && order.mp_payment_id === room.mp_payment_id;
}
