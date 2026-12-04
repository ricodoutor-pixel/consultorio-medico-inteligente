import { createClient } from "npm:@supabase/supabase-js@2";
import { getCorsHeaders } from "../_shared/cors.ts";
import { requireServiceAuth } from "../_shared/service-auth.ts";
import { notifyRecipientOnce } from "../_shared/payment-notify.ts";
import { listWhatsAppOptOutJids } from "../_shared/whatsapp-suppression.ts";
import {
  checkoutRecoveryDue,
  checkoutRecoveryMessage,
  isPhoneOptedOut,
  normalizePhone,
  withinRecoveryWindow,
} from "../_shared/checkout-recovery.ts";

interface RecoveryOrder {
  id: string;
  external_reference: string;
  mp_payment_id: string | null;
  amount: number;
  patient_whatsapp: string;
  updated_at: string;
}

interface MercadoPagoPayment {
  id?: number | string;
  status?: string;
  external_reference?: string;
  transaction_amount?: number;
}

const json = (body: unknown, status: number, headers: Record<string, string>) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, "Content-Type": "application/json" },
  });

async function verifyPayment(
  paymentId: string,
  externalReference: string,
  expectedAmount: number,
  token: string,
): Promise<"approved" | "pending" | "not_eligible" | "unavailable"> {
  try {
    const response = await fetch(
      `https://api.mercadopago.com/v1/payments/${encodeURIComponent(paymentId)}`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (!response.ok) return "unavailable";

    const payment = (await response.json()) as MercadoPagoPayment;
    if (
      String(payment.id ?? "") !== paymentId ||
      payment.external_reference !== externalReference ||
      !Number.isFinite(Number(payment.transaction_amount)) ||
      Math.abs(Number(payment.transaction_amount) - expectedAmount) > 0.01
    ) {
      return "not_eligible";
    }

    if (payment.status === "approved") return "approved";
    if (["pending", "in_process", "rejected", "cancelled"].includes(payment.status ?? "")) return "pending";
    return "not_eligible";
  } catch {
    return "unavailable";
  }
}

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405, corsHeaders);

  const authError = requireServiceAuth(req, corsHeaders);
  if (authError) return authError;

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const mercadoPagoToken =
    Deno.env.get("MERCADO_PAGO_ACCESS_TOKEN") ?? Deno.env.get("MERCADOPAGO_ACCESS_TOKEN");
  if (!supabaseUrl || !serviceRoleKey || !mercadoPagoToken) {
    return json({ error: "Recovery service is not configured" }, 503, corsHeaders);
  }

  const now = new Date();
  if (!withinRecoveryWindow(now)) {
    return json({ ok: true, skipped: "outside_business_window" }, 200, corsHeaders);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey);
  const earliest = new Date(now.getTime() - 90 * 60_000).toISOString();
  const latest = new Date(now.getTime() - 45 * 60_000).toISOString();
  const { data: orders, error: orderError } = await supabase
    .from("orientacao_tecnica_orders")
    .select("id, external_reference, mp_payment_id, amount, patient_whatsapp, updated_at")
    .eq("status", "pending")
    .not("mp_payment_id", "is", null)
    .gte("updated_at", earliest)
    .lte("updated_at", latest)
    .order("updated_at", { ascending: true })
    .limit(100);

  if (orderError) {
    console.error("[checkout-recovery] pending order lookup failed");
    return json({ error: "Unable to inspect pending orders" }, 500, corsHeaders);
  }

  let optOutJids: string[];
  try {
    optOutJids = await listWhatsAppOptOutJids(supabase);
  } catch {
    console.error("[checkout-recovery] opt-out lookup failed");
    return json({ error: "Unable to verify WhatsApp suppression" }, 503, corsHeaders);
  }

  let sent = 0;
  let skipped = 0;
  let verificationUnavailable = 0;
  let preferenceErrors = 0;

  for (const order of (orders ?? []) as RecoveryOrder[]) {
    const phone = normalizePhone(order.patient_whatsapp);
    if (
      !phone ||
      isPhoneOptedOut(phone, optOutJids) ||
      !order.mp_payment_id ||
      !checkoutRecoveryDue(order.updated_at, now)
    ) {
      skipped++;
      continue;
    }

    const { data: preference, error: preferenceError } = await supabase
      .from("whatsapp_preferences")
      .select("optin_recovery, optin_recovery_at")
      .eq("phone", phone)
      .maybeSingle();
    if (preferenceError) {
      preferenceErrors++;
      continue;
    }
    if (!preference?.optin_recovery || !preference.optin_recovery_at) {
      skipped++;
      continue;
    }

    const paymentStatus = await verifyPayment(
      order.mp_payment_id,
      order.external_reference,
      Number(order.amount),
      mercadoPagoToken,
    );
    if (paymentStatus === "unavailable") {
      verificationUnavailable++;
      continue;
    }
    if (paymentStatus !== "pending") {
      skipped++;
      continue;
    }

    const accepted = await notifyRecipientOnce(supabase, {
      key: `checkout-recovery:${order.id}`,
      phone,
      text: checkoutRecoveryMessage(),
      service: "recuperacao_checkout",
    });
    if (accepted) sent++;
    else skipped++;
  }

  return json(
    {
      ok: preferenceErrors === 0,
      checked: orders?.length ?? 0,
      sent,
      skipped,
      verification_unavailable: verificationUnavailable,
      preference_errors: preferenceErrors,
    },
    200,
    corsHeaders,
  );
});
