/** Financial totals use confirmed ledger rows, never pending checkout amounts. */
export type OrientationLedgerRow = { id: string; status: string; amount: number | string | null; mp_payment_id: string | null };
export type AppointmentLedgerRow = { id: string; payment_status: string | null; amount: number | string | null; payment_id?: string | null };
export function patientPaidSummary(orientations: OrientationLedgerRow[], appointments: AppointmentLedgerRow[]) {
  const seen = new Set<string>();
  const paidOrientations = orientations.filter(row => ["approved", "completed", "dispatched"].includes(row.status) && !!row.mp_payment_id);
  const sum = (key: string, amount: number | string | null) => {
    if (seen.has(key)) return 0;
    seen.add(key);
    const value = Number(amount);
    return Number.isFinite(value) && value > 0 ? value : 0;
  };
  const orientationTotal = paidOrientations.reduce((total, row) => total + sum(`mp:${row.mp_payment_id}`, row.amount), 0);
  const appointmentTotal = appointments.filter(row => row.payment_status === "paid" || row.payment_status === "approved")
    .reduce((total, row) => total + sum(row.payment_id ? `mp:${row.payment_id}` : `appointment:${row.id}`, row.amount), 0);
  return { orientations: new Set(paidOrientations.map(row => row.id)).size, totalSpent: orientationTotal + appointmentTotal };
}
