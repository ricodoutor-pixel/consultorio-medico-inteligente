const MINUTE = 60_000;
import { isPhoneOptedOut, normalizePhone } from "./whatsapp-suppression.ts";
export { isPhoneOptedOut, normalizeOptOutJid, normalizePhone } from "./whatsapp-suppression.ts";

/** O Pix vale 30 minutos (pix-reuse.ts): a ajuda sai entre 10 e 25 minutos, enquanto o mesmo Pix ainda funciona. */
export const RECOVERY_MIN_AGE_MS = 10 * MINUTE;
export const RECOVERY_MAX_AGE_MS = 25 * MINUTE;
export const SITE_URL = "https://www.plantayraiz.com.br";

export function checkoutRecoveryDue(createdAt: string, now: Date): boolean {
  const created = Date.parse(createdAt);
  if (!Number.isFinite(created)) return false;
  const age = now.getTime() - created;
  return age >= RECOVERY_MIN_AGE_MS && age <= RECOVERY_MAX_AGE_MS;
}

/** Horário de Brasília das 08h às 21h: ninguém recebe mensagem de cobrança de madrugada. */
export function withinRecoveryWindow(now: Date): boolean {
  const hour = Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Sao_Paulo",
      hour: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .find((part) => part.type === "hour")?.value,
  );
  return Number.isInteger(hour) && hour >= 8 && hour < 21;
}

function firstName(name?: string | null): string {
  const first = String(name ?? "").trim().split(/\s+/)[0] ?? "";
  if (first.length < 2 || /^paciente$/i.test(first) || /\d/.test(first)) return "";
  return first.charAt(0).toLocaleUpperCase("pt-BR") + first.slice(1).toLocaleLowerCase("pt-BR");
}

/** Sem dados clínicos: só o pedido, o link de pagamento e a saída. */
export function checkoutRecoveryMessage(opts: { name?: string | null; externalReference?: string | null } = {}): string {
  const name = firstName(opts.name);
  const ref = String(opts.externalReference ?? "").trim();
  const link = `${SITE_URL}/orientacao-tecnica${/^[A-Za-z0-9_:-]{4,120}$/.test(ref) ? `?ref=${encodeURIComponent(ref)}` : ""}`;
  return [
    `Oi${name ? `, ${name}` : ""}! Aqui é a Enfª Brisa, assistente virtual da Planta y Raiz.`,
    "O pagamento da sua Orientação Técnica ainda não foi concluído. Ficou alguma dúvida? É só responder aqui.",
    `Para concluir por Pix ou cartão: ${link}`,
    "",
    "Se não quiser receber, responda SAIR.",
  ].join("\n");
}

type Store = { from(table: string): any };
type PaymentCheck = "approved" | "pending" | "not_eligible" | "unavailable";

export interface RecoveryDeps {
  sb: Store;
  now: Date;
  optOutJids: readonly string[];
  verifyPayment: (paymentId: string, externalReference: string, amount: number) => Promise<PaymentCheck>;
  notifyOnce: (input: { key: string; phone: string; text: string; service: string }) => Promise<boolean>;
}

/** Pix da Orientação gerado e não pago: uma única mensagem, só a quem autorizou no pagamento. */
export async function runCheckoutRecovery(deps: RecoveryDeps) {
  const { sb, now } = deps;
  const result = { checked: 0, sent: 0, skipped: 0, verification_unavailable: 0, errors: [] as string[] };
  if (!withinRecoveryWindow(now)) return { ...result, skipped_reason: "outside_business_window" };

  const { data: orders, error } = await sb
    .from("orientacao_tecnica_orders")
    .select("id, external_reference, mp_payment_id, amount, patient_whatsapp, patient_name, created_at")
    .eq("status", "pending")
    .not("mp_payment_id", "is", null)
    .gte("created_at", new Date(now.getTime() - RECOVERY_MAX_AGE_MS).toISOString())
    .lte("created_at", new Date(now.getTime() - RECOVERY_MIN_AGE_MS).toISOString())
    .order("created_at", { ascending: true })
    .limit(100);
  if (error) {
    result.errors.push("checkout_recovery: pending order lookup failed");
    return result;
  }

  for (const order of (orders ?? []) as Array<{
    id: string; external_reference: string; mp_payment_id: string | null; amount: number;
    patient_whatsapp: string; patient_name: string | null; created_at: string;
  }>) {
    result.checked++;
    const phone = normalizePhone(String(order.patient_whatsapp ?? ""));
    if (!phone || !order.mp_payment_id || isPhoneOptedOut(phone, deps.optOutJids) || !checkoutRecoveryDue(order.created_at, now)) {
      result.skipped++;
      continue;
    }
    const { data: pref, error: prefError } = await sb
      .from("whatsapp_preferences")
      .select("optin_recovery, optin_recovery_at")
      .eq("phone", phone)
      .maybeSingle();
    if (prefError) {
      result.errors.push("checkout_recovery: preference lookup failed");
      continue;
    }
    if (!pref?.optin_recovery || !pref.optin_recovery_at) {
      result.skipped++;
      continue;
    }
    const status = await deps.verifyPayment(String(order.mp_payment_id), order.external_reference, Number(order.amount));
    if (status === "unavailable") {
      result.verification_unavailable++;
      continue;
    }
    if (status !== "pending") {
      result.skipped++;
      continue;
    }
    const ok = await deps.notifyOnce({
      key: `checkout-recovery:${order.id}`,
      phone,
      text: checkoutRecoveryMessage({ name: order.patient_name, externalReference: order.external_reference }),
      service: "recuperacao_checkout",
    });
    if (ok) result.sent++;
    else result.skipped++;
  }
  return result;
}

/** Confere no Mercado Pago que o Pix é deste pedido e continua sem pagamento. */
export async function verifyMercadoPagoPending(
  paymentId: string,
  externalReference: string,
  expectedAmount: number,
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<PaymentCheck> {
  try {
    const response = await fetchImpl(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(paymentId)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) return "unavailable";
    const payment = await response.json() as { id?: number | string; status?: string; external_reference?: string; transaction_amount?: number };
    if (
      String(payment.id ?? "") !== paymentId ||
      payment.external_reference !== externalReference ||
      !Number.isFinite(Number(payment.transaction_amount)) ||
      Math.abs(Number(payment.transaction_amount) - expectedAmount) > 0.01
    ) return "not_eligible";
    if (payment.status === "approved") return "approved";
    if (["pending", "in_process"].includes(payment.status ?? "")) return "pending";
    return "not_eligible";
  } catch {
    return "unavailable";
  }
}

/** Grava a autorização do paciente (marcada por ele no pagamento) para ajuda e lembretes por WhatsApp. */
export async function recordWhatsAppOptins(
  sb: Store,
  rawPhone: string,
  optins: { recovery?: boolean; appointment?: boolean },
  now = new Date(),
): Promise<boolean> {
  const phone = normalizePhone(String(rawPhone ?? ""));
  if (!phone || (!optins.recovery && !optins.appointment)) return false;
  const at = now.toISOString();
  const row: Record<string, unknown> = { phone };
  if (optins.recovery) { row.optin_recovery = true; row.optin_recovery_at = at; }
  if (optins.appointment) { row.optin_appointment = true; row.optin_appointment_at = at; }
  const { error } = await sb.from("whatsapp_preferences").upsert(row, { onConflict: "phone" });
  return !error;
}
