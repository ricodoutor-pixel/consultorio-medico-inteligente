// Agendamento presencial (clinic_bookings): cria o Pix, confirma pelo webhook e avisa no WhatsApp.
// Referência própria "clinic_booking:<id>": nunca passa pela fila de telemedicina de appointments.
import { notifyRecipientOnce } from "./payment-notify.ts";
import { formatPaymentName, OFFICIAL_RECEIVER_NAME, pixServiceInfo } from "./payment-catalog.ts";
import { pixExpirationIso } from "./pix-reuse.ts";

declare const Deno: { env: { get(name: string): string | undefined } };

type Sb = { from: (t: string) => any };

export const CLINIC_REF = "clinic_booking:";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** O horário fica preso por 40 min (SQL) e o Pix vale 30: passado isto, não dá mais para gerar Pix novo. */
const MAX_AGE_TO_CREATE_PIX_MS = 8 * 60_000;

const COLUMNS =
  "id, code, patient_id, patient_name, patient_whatsapp, kind, amount, scheduled_at, status, payment_id, qr_code, qr_code_base64, created_at, partner_clinics(name, address, city, state, slug)";

export type ClinicNotice = "reserved" | "pending_payment" | "paid" | "paid_conflict" | "refunded";

const TITLES: Record<ClinicNotice, string> = {
  reserved: "nova reserva presencial (sem pagamento)",
  pending_payment: "novo agendamento presencial, aguardando Pix",
  paid: "agendamento presencial PAGO",
  paid_conflict: "ATENÇÃO: Pix pago, mas o horário já foi ocupado. Remarque ou devolva",
  refunded: "pagamento presencial devolvido",
};

const when = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
  });

/** Aviso ao administrador. O nome do exame fica só no painel (dado de saúde não vai por WhatsApp). */
export function buildAdminNotice(b: any, event: ClinicNotice): string {
  return [
    `Planta y Raiz — ${TITLES[event]}.`,
    `Clínica: ${b.partner_clinics?.name ?? "-"}`,
    `Paciente: ${b.patient_name} (${b.patient_whatsapp})`,
    `Tipo: ${b.kind === "consulta" ? "Consulta" : "Exame"}`,
    `Data: ${when(b.scheduled_at)}`,
    `Valor: R$ ${Number(b.amount).toFixed(2).replace(".", ",")}`,
    `Código: ${b.code}`,
    "Detalhes: https://www.plantayraiz.com.br/admin/rede-presencial",
  ].join("\n");
}

export function buildPatientNotice(b: any): string {
  const c = b.partner_clinics ?? {};
  return `Planta y Raiz: pagamento confirmado. Seu horário na ${c.name} é ${when(b.scheduled_at)}.\n` +
    `Endereço: ${c.address}, ${c.city}/${c.state}\nCódigo: ${b.code}`;
}

/** Reserva de exame: sem o nome do exame (dado de saúde), só o link do preparo. */
export function buildPatientReservedNotice(b: any): string {
  const c = b.partner_clinics ?? {};
  return `Planta y Raiz: reserva recebida na ${c.name} para ${when(b.scheduled_at)}. Nada foi cobrado: o pagamento é na clínica, no dia.\n` +
    `Endereço: ${c.address}, ${c.city}/${c.state}\nCódigo: ${b.code}\n` +
    `Veja como se preparar: https://www.plantayraiz.com.br/presencial/${c.slug}#preparo`;
}

async function notifyAdmin(sb: Sb, b: any, event: ClinicNotice): Promise<void> {
  await notifyRecipientOnce(sb, {
    key: `${CLINIC_REF}${b.id}:admin:${event}`,
    phone: Deno.env.get("ADMIN_WHATSAPP") || "5511987131241",
    text: buildAdminNotice(b, event),
    service: "Rede presencial",
  });
}

const brazilPhone = (p: string) => (p.length <= 11 ? `55${p}` : p);

function inBackground(task: Promise<unknown>): void {
  const safe = task.catch((e) => console.error("[clinic-booking] aviso falhou", (e as Error).message));
  (globalThis as any).EdgeRuntime?.waitUntil?.(safe);
}

/** Chamado pelo mp-checkout. Devolve a reserva sem cobrança ou o Pix do agendamento do próprio paciente. */
export async function checkoutClinicBooking(
  sb: Sb,
  i: { bookingId: string; userId: string; email?: string | null; token: string; supabaseUrl: string },
): Promise<{ status: number; body: Record<string, unknown> }> {
  if (!UUID.test(i.bookingId)) return { status: 400, body: { error: "Agendamento inválido" } };
  const { data: b } = await sb.from("clinic_bookings").select(COLUMNS).eq("id", i.bookingId).maybeSingle();
  if (!b || b.patient_id !== i.userId) return { status: 404, body: { error: "Agendamento não encontrado" } };

  if (b.status === "reserved") {
    inBackground(notifyAdmin(sb, b, "reserved"));
    inBackground(notifyRecipientOnce(sb, {
      key: `${CLINIC_REF}${b.id}:patient:reserved`, phone: brazilPhone(b.patient_whatsapp),
      text: buildPatientReservedNotice(b), service: "Rede presencial",
    }));
    return { status: 200, body: { success: true, reserved: true, code: b.code } };
  }
  if (b.status !== "pending_payment") return { status: 409, body: { error: "Este agendamento não está aguardando pagamento." } };

  const description = formatPaymentName(b.kind === "consulta" ? "Consulta Presencial" : "Exame Presencial");
  const pix = (qr: string, qr64: string, id: string) => ({
    status: 200,
    body: {
      success: true, payment_id: id, qr_code: qr, qr_code_base64: qr64, amount: Number(b.amount),
      code: b.code, description, receiver_name: OFFICIAL_RECEIVER_NAME,
    },
  });
  if (b.qr_code && b.payment_id) return pix(b.qr_code, b.qr_code_base64, b.payment_id);
  if (Date.now() - new Date(b.created_at).getTime() > MAX_AGE_TO_CREATE_PIX_MS) {
    return { status: 409, body: { error: "O prazo deste horário terminou. Escolha o horário de novo." } };
  }

  const amount = Number(Number(b.amount).toFixed(2));
  const res = await fetch("https://api.mercadopago.com/v1/payments", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${i.token}`,
      "Content-Type": "application/json",
      "X-Idempotency-Key": `${CLINIC_REF}${b.id}`,
    },
    body: JSON.stringify({
      transaction_amount: amount,
      description,
      ...pixServiceInfo("presencial", description, amount, undefined, {
        category_id: "services", description: "Atendimento presencial em clínica parceira.",
      }),
      payment_method_id: "pix",
      date_of_expiration: pixExpirationIso(),
      payer: {
        // A conta que recebe não pode pagar a si mesma (mesma regra do mp-checkout).
        email: i.email && !i.email.toLowerCase().includes("plantayraiz") ? i.email : "cliente@plantayraiz.com.br",
        first_name: b.patient_name.split(" ")[0],
        last_name: b.patient_name.split(" ").slice(1).join(" ") || "Cliente",
      },
      external_reference: `${CLINIC_REF}${b.id}`,
      notification_url: `${i.supabaseUrl}/functions/v1/mercadopago-webhook`,
      metadata: { type: "clinic_booking", user_id: i.userId },
    }),
  });
  const mp = await res.json().catch(() => ({}));
  const t = mp?.point_of_interaction?.transaction_data;
  if (!res.ok || !t?.qr_code) {
    console.error("[clinic-booking] pix falhou", res.status, mp?.error);
    return { status: 502, body: { error: "Não foi possível gerar o Pix agora. Tente de novo." } };
  }
  await sb.from("clinic_bookings")
    .update({ payment_id: String(mp.id), qr_code: t.qr_code, qr_code_base64: t.qr_code_base64 })
    .eq("id", b.id);
  inBackground(notifyAdmin(sb, b, "pending_payment"));
  return pix(t.qr_code, t.qr_code_base64, String(mp.id));
}

/** Chamado pelo webhook, com o pagamento já consultado na API do Mercado Pago. Erro de banco lança exceção. */
export async function settleClinicPayment(sb: Sb, payment: any): Promise<string> {
  const id = String(payment.external_reference ?? "").slice(CLINIC_REF.length);
  if (!UUID.test(id)) return "ignored";
  const { data: b, error } = await sb.from("clinic_bookings").select(COLUMNS).eq("id", id).maybeSingle();
  if (error) throw new Error(`clinic_booking_read:${error.code}`);
  if (!b) return "not_found";
  const paymentId = String(payment.id);

  if (payment.status === "refunded" || payment.status === "charged_back") {
    if (b.payment_id !== paymentId || b.status === "refunded") return "ignored";
    const { error: e } = await sb.from("clinic_bookings").update({ status: "refunded" }).eq("id", id);
    if (e) throw new Error(`clinic_booking_refund:${e.code}`);
    inBackground(notifyAdmin(sb, b, "refunded"));
    return "refunded";
  }
  if (payment.status !== "approved") return "waiting";

  if (Number(payment.transaction_amount || 0) + 0.009 < Number(b.amount)) {
    await sb.from("audit_log").insert({
      action: "payment_blocked_amount_mismatch", table_name: "clinic_bookings", record_id: id,
      new_data: { payment_id: paymentId, paid_amount: payment.transaction_amount, expected_amount: b.amount },
    });
    return "amount_mismatch";
  }

  // Só sai de pendente (ou cancelado por prazo); aviso repetido do Mercado Pago não muda nada.
  const confirm = (status: string) =>
    sb.from("clinic_bookings")
      .update({ status, payment_id: paymentId, paid_at: new Date().toISOString() })
      .eq("id", id).in("status", ["pending_payment", "cancelled"]).select("id");
  let outcome: ClinicNotice = "paid";
  let r = await confirm("paid");
  if (r.error?.code === "23505") {
    outcome = "paid_conflict";
    r = await confirm("paid_conflict");
  }
  if (r.error) throw new Error(`clinic_booking_confirm:${r.error.code}`);
  if (!r.data?.length) return "already_processed";

  inBackground(notifyAdmin(sb, b, outcome));
  if (outcome === "paid") {
    inBackground(notifyRecipientOnce(sb, {
      key: `${CLINIC_REF}${id}:patient:paid`, phone: brazilPhone(b.patient_whatsapp),
      text: buildPatientNotice(b), service: "Rede presencial",
    }));
  }
  return outcome;
}
