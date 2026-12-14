// Agendamento presencial (clinic_bookings): cria o pagamento (Pix ou cartão), confirma pelo webhook e envia o comprovante.
// Referência própria "clinic_booking:<id>": nunca passa pela fila de telemedicina de appointments.
import { clinicAddress, paymentMethodLabel, receiptData, receiptFileName, routeLink } from "./clinic-receipt.ts";
import { notifyRecipientEmailOnce, notifyRecipientOnce } from "./payment-notify.ts";
import { FALLBACK_DESCRIPTOR, formatPaymentName, mpItem, OFFICIAL_RECEIVER_NAME, pixServiceInfo } from "./payment-catalog.ts";
import { pixExpirationIso } from "./pix-reuse.ts";

declare const Deno: { env: { get(name: string): string | undefined } };

type Sb = { from: (t: string) => any; rpc?: (fn: string, args?: Record<string, unknown>) => any };

export const CLINIC_REF = "clinic_booking:";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SITE = "https://www.plantayraiz.com.br";
const PLATFORM_EMAIL = "contato@plantayraiz.com.br";
/** Reserva provisória: o horário fica preso por 15 min enquanto o paciente paga (mesma regra no SQL). */
export const HOLD_MS = 15 * 60_000;

const COLUMNS =
  "id, code, patient_id, patient_name, patient_whatsapp, patient_cpf, patient_email, service_id, service_name, kind, amount, scheduled_at, status, payment_id, payment_method, qr_code, qr_code_base64, created_at, partner_clinics(name, address, neighborhood, city, state, zip_code, slug, services)";

export type ClinicNotice = "reserved" | "pending_payment" | "paid" | "paid_conflict" | "paid_twice" | "refunded";

const TITLES: Record<ClinicNotice, string> = {
  reserved: "nova reserva presencial (sem pagamento)",
  pending_payment: "novo agendamento presencial, aguardando pagamento",
  paid: "agendamento presencial PAGO",
  paid_conflict: "ATENÇÃO: pagamento aprovado, mas o horário já foi ocupado. Remarque ou devolva",
  paid_twice: "ATENÇÃO: o mesmo agendamento foi pago duas vezes. Devolva um dos pagamentos",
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

export function buildPatientNotice(b: any, withPdf = false): string {
  const c = b.partner_clinics ?? {};
  const address = clinicAddress(c);
  return `Planta y Raiz: pagamento confirmado. Seu horário na ${c.name} é ${when(b.scheduled_at)}.\n` +
    `Endereço: ${address}\nRota: ${routeLink(address)}\nCódigo: ${b.code}\n` +
    (withPdf ? "O comprovante está em anexo: apresente-o na recepção da clínica." : `Apresente o código na recepção. Comprovante: ${SITE}/dashboard#agendamentos`);
}

/** Reserva sem cobrança: sem o nome do exame (dado de saúde), só o link do preparo. */
export function buildPatientReservedNotice(b: any): string {
  const c = b.partner_clinics ?? {};
  if (b.kind === "consulta") {
    return `Planta y Raiz: horário reservado na ${c.name} para ${when(b.scheduled_at)}. Nada foi cobrado.\n` +
      `Quando o médico for confirmado, enviamos o nome, o CRM e o pagamento de R$ ${Number(b.amount).toFixed(2).replace(".", ",")}.\n` +
      `Endereço: ${clinicAddress(c)}\nCódigo: ${b.code}`;
  }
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

export interface BookingEmail { to: string; subject: string; lines: string[]; pdf?: { base64: string; fileName: string } | null }

const escHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** E-mail transacional direto pelo Brevo, porque a fila de e-mails não leva anexo. */
async function sendBookingEmail(m: BookingEmail) {
  const key = Deno.env.get("BREVO_API_KEY");
  if (!key) return { ok: false, http: 400, error: "email_not_configured", ms: 0 };
  const t0 = Date.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30_000);
  try {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": key, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        sender: { name: Deno.env.get("BREVO_SENDER_NAME") || "Planta y Raiz", email: Deno.env.get("BREVO_SENDER_EMAIL") || PLATFORM_EMAIL },
        to: [{ email: m.to }],
        subject: m.subject,
        htmlContent: m.lines.map((x) => `<p style="font:16px/1.5 Arial,sans-serif;color:#191919">${escHtml(x)}</p>`).join(""),
        textContent: m.lines.join("\n\n"),
        ...(m.pdf ? { attachment: [{ content: m.pdf.base64, name: m.pdf.fileName }] } : {}),
      }),
      signal: ctrl.signal,
    });
    await res.text().catch(() => "");
    return { ok: res.ok, http: res.status, error: res.ok ? null : `email_http_${res.status}`, ms: Date.now() - t0 };
  } catch (e) {
    return { ok: false, http: null, error: (e as Error).message.slice(0, 200), ms: Date.now() - t0 };
  } finally {
    clearTimeout(timer);
  }
}

const emailOnce = (sb: Sb, key: string, m: BookingEmail) =>
  notifyRecipientEmailOnce(sb, { key, email: m.to, service: "Rede presencial", customSender: () => sendBookingEmail(m) });

/** WhatsApp falhou: o alerta vai por e-mail, já que o WhatsApp é o que está fora do ar. */
async function alertWhatsappDown(sb: Sb, key: string, code: string, emailed: boolean): Promise<void> {
  await emailOnce(sb, `${key}:alerta-whatsapp`, {
    to: Deno.env.get("BREVO_SENDER_EMAIL") || PLATFORM_EMAIL,
    subject: "ALERTA: o WhatsApp não entregou um aviso de agendamento",
    lines: [
      `O aviso do agendamento ${code} não saiu pelo WhatsApp da Planta y Raiz. Confira se ele está conectado.`,
      emailed ? "O paciente recebeu o mesmo aviso por e-mail." : "O e-mail ao paciente também falhou: envie o comprovante manualmente pelo painel.",
    ],
  });
}

const prepLines = (b: any): string[] => receiptData(b).prep.map((x) => `- ${x}`);

/** Pagamento aprovado: comprovante em PDF pelo WhatsApp e por e-mail. */
export async function sendReceipt(sb: Sb, b: any): Promise<void> {
  let pdf: { base64: string; fileName: string } | null = null;
  try {
    const { receiptPdfBase64 } = await import("./clinic-receipt-pdf.ts");
    pdf = { base64: await receiptPdfBase64(receiptData(b)), fileName: receiptFileName(b.code) };
  } catch (e) {
    console.error("[clinic-booking] PDF do comprovante falhou", (e as Error).message);
  }
  const key = `${CLINIC_REF}${b.id}:patient:paid`;
  const text = buildPatientNotice(b, Boolean(pdf));
  const [byWhats, byEmail] = await Promise.all([
    notifyRecipientOnce(sb, { key, phone: brazilPhone(b.patient_whatsapp), text, service: "Rede presencial", document: pdf }),
    b.patient_email
      ? emailOnce(sb, `${key}:email`, { to: b.patient_email, subject: `Comprovante do seu agendamento (${b.code})`, lines: text.split("\n"), pdf })
      : Promise.resolve(false),
  ]);
  if (!byWhats) await alertWhatsappDown(sb, key, b.code, byEmail);
}

export type ClinicReminder = "24h" | "2h";

/** 24 h: entre 20 e 24 horas antes; 2 h: entre 30 minutos e 2 horas antes. */
export function clinicReminderDue(scheduledAt: string, now: Date): ClinicReminder | null {
  const hours = (new Date(scheduledAt).getTime() - now.getTime()) / 3_600_000;
  if (hours > 20 && hours <= 24) return "24h";
  return hours > 0.5 && hours <= 2 ? "2h" : null;
}

/** Lembrete com o preparo, sem o nome do exame (dado de saúde não vai por mensagem automática). */
export function buildReminder(b: any): string {
  const c = b.partner_clinics ?? {};
  const prep = prepLines(b);
  return [
    `Planta y Raiz: lembrete do seu horário na ${c.name}, ${when(b.scheduled_at)}.`,
    ...(prep.length ? ["Como se preparar:", ...prep] : []),
    `Endereço: ${clinicAddress(c)}`, `Rota: ${routeLink(clinicAddress(c))}`,
    `Apresente o comprovante na recepção. Código: ${b.code}`,
    CLINIC_CONFIRM_LINE,
  ].join("\n");
}

/** Linha acrescentada ao lembrete: o robô do WhatsApp registra a presença quando o paciente responde "1". */
export const CLINIC_CONFIRM_LINE = "Para confirmar sua presença, responda 1.";

/** Ajuda única para o Pix de agendamento presencial ainda não pago (sem nome de exame). */
export function buildPendingPixHelp(b: any): string {
  const c = b.partner_clinics ?? {};
  return [
    `Planta y Raiz: seu horário na ${c.name ?? "clínica parceira"}, ${when(b.scheduled_at)}, está reservado por poucos minutos aguardando o pagamento.`,
    "Ficou alguma dúvida com o Pix? É só responder aqui.",
    `Para concluir: ${SITE}/dashboard`,
    "",
    "Se não quiser receber, responda SAIR.",
  ].join("\n");
}

/** Pix gerado há 3 a 13 minutos (a reserva dura 15): uma única ajuda por agendamento. */
export async function helpPendingClinicPix(sb: Sb, now: Date, isSuppressed: (phone: string) => boolean): Promise<number> {
  const { data, error } = await sb.from("clinic_bookings").select(COLUMNS).eq("status", "pending_payment")
    .gte("created_at", new Date(now.getTime() - 13 * 60_000).toISOString())
    .lte("created_at", new Date(now.getTime() - 3 * 60_000).toISOString()).limit(100);
  if (error) throw new Error(`clinic_pix_help:${error.code}`);
  let sent = 0;
  for (const b of (data ?? []) as any[]) {
    if (!b.payment_id) continue;
    const phone = brazilPhone(String(b.patient_whatsapp ?? ""));
    if (!phone || isSuppressed(phone)) continue;
    const ok = await notifyRecipientOnce(sb, { key: `${CLINIC_REF}${b.id}:patient:pix-ajuda`, phone, text: buildPendingPixHelp(b), service: "Rede presencial" });
    if (ok) sent++;
  }
  return sent;
}

/** Resumo das 19h para a equipe da clínica: só contagens e valores, nenhum dado de paciente. */
export function buildClinicDailySummary(clinicName: string, s: Record<string, number | string>): string {
  const brl = (v: unknown) => `R$ ${Number(v ?? 0).toFixed(2).replace(".", ",")}`;
  return [
    `Planta y Raiz · resumo do dia · ${clinicName}`,
    `• Agendados hoje: ${s.scheduled ?? 0} · realizados: ${s.done ?? 0} · faltas: ${s.no_show ?? 0}`,
    `• Novos pagamentos: ${s.new_paid ?? 0} (${brl(s.paid_gross)} bruto)`,
    `• Pix sem pagamento hoje: ${s.pix_unpaid ?? 0}`,
    `• Amanhã: ${s.tomorrow ?? 0} agendados · ${s.tomorrow_confirmed ?? 0} já confirmaram`,
    `Detalhes no painel: ${SITE}/clinica/painel`,
  ].join("\n");
}

export async function sendClinicDailySummaries(sb: Sb, now: Date, isSuppressed: (phone: string) => boolean): Promise<number> {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" })
    .formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  if (Number(get("hour")) !== 19) return 0;
  const day = `${get("year")}-${get("month")}-${get("day")}`;
  const { data: clinics, error } = await sb.from("partner_clinics").select("id, name").eq("status", "active").eq("kyc_status", "approved");
  if (error) throw new Error(`clinic_daily_summary:${error.code}`);
  let sent = 0;
  for (const c of (clinics ?? []) as Array<{ id: string; name: string }>) {
    const { data: members } = await sb.from("clinic_members").select("user_id").eq("clinic_id", c.id);
    if (!members?.length) continue;
    const { data: summary, error: sErr } = await sb.rpc!("clinic_daily_summary", { _clinic: c.id, _day: day });
    if (sErr || !summary) continue;
    const text = buildClinicDailySummary(c.name, summary as Record<string, number>);
    for (const m of members as Array<{ user_id: string }>) {
      const { data: prof } = await sb.from("profiles").select("whatsapp, phone").eq("id", m.user_id).maybeSingle();
      const raw = String((prof as any)?.whatsapp || (prof as any)?.phone || "").replace(/\D/g, "");
      if (!/^\d{10,13}$/.test(raw)) continue;
      const phone = brazilPhone(raw);
      if (isSuppressed(phone)) continue;
      const ok = await notifyRecipientOnce(sb, { key: `clinic-daily:${c.id}:${day}:${m.user_id}`, phone, text, service: "Rede presencial" });
      if (ok) sent++;
    }
  }
  return sent;
}

/** Chamado pelo consultation-reminders (cron). Cada lembrete sai uma vez por canal. */
export async function remindClinicBookings(sb: Sb, now: Date, isSuppressed: (phone: string) => boolean): Promise<number> {
  const { data, error } = await sb.from("clinic_bookings").select(COLUMNS).eq("status", "paid").is("attendance", null)
    .gt("scheduled_at", now.toISOString()).lte("scheduled_at", new Date(now.getTime() + 24 * 3_600_000).toISOString()).limit(300);
  if (error) throw new Error(`clinic_reminders:${error.code}`);
  let sent = 0;
  for (const b of (data ?? []) as any[]) {
    const due = clinicReminderDue(b.scheduled_at, now);
    if (!due) continue;
    const key = `${CLINIC_REF}${b.id}:patient:lembrete-${due}`;
    const { data: already } = await sb.from("payment_notify_log").select("status").eq("external_reference", key).maybeSingle();
    if (already && already.status !== "failed") continue;
    const phone = brazilPhone(b.patient_whatsapp);
    const text = buildReminder(b);
    const ok = !isSuppressed(phone) && await notifyRecipientOnce(sb, { key, phone, text, service: "Rede presencial" });
    if (ok) { sent++; continue; }
    const emailed = b.patient_email
      ? await emailOnce(sb, `${key}:email`, { to: b.patient_email, subject: "Lembrete do seu agendamento", lines: text.split("\n") }) : false;
    if (emailed) sent++;
    if (!isSuppressed(phone)) await alertWhatsappDown(sb, key, b.code, emailed);
  }
  return sent;
}

/** Chamado pelo mp-checkout: Pix ou link do cartão para o agendamento do próprio paciente. */
export async function checkoutClinicBooking(
  sb: Sb,
  i: { bookingId: string; userId: string; email?: string | null; token: string; supabaseUrl: string; method?: "pix" | "card" },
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
    if (b.patient_email) {
      inBackground(emailOnce(sb, `${CLINIC_REF}${b.id}:patient:reserved:email`, {
        to: b.patient_email, subject: `Seu horário está reservado (${b.code})`, lines: buildPatientReservedNotice(b).split("\n"),
      }));
    }
    // O WhatsApp pode estar fora: a plataforma também recebe por e-mail.
    inBackground(emailOnce(sb, `${CLINIC_REF}${b.id}:admin:reserved:email`, {
      to: PLATFORM_EMAIL, subject: `Nova reserva presencial (${b.code})`, lines: buildAdminNotice(b, "reserved").split("\n"),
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
  const deadline = new Date(b.created_at).getTime() + HOLD_MS;
  if (Date.now() > deadline - 60_000) {
    return { status: 409, body: { error: "O prazo deste horário terminou. Escolha o horário de novo." } };
  }
  const amount = Number(Number(b.amount).toFixed(2));
  // A conta que recebe não pode pagar a si mesma (mesma regra do mp-checkout).
  const typed = b.patient_email || i.email;
  const email = typed && !typed.toLowerCase().includes("plantayraiz") ? typed : "cliente@plantayraiz.com.br";
  const payer = {
    email,
    first_name: b.patient_name.split(" ")[0],
    last_name: b.patient_name.split(" ").slice(1).join(" ") || "Cliente",
    ...(b.patient_cpf ? { identification: { type: "CPF", number: b.patient_cpf } } : {}),
  };

  if (i.method === "card") {
    const back = `${SITE}/presencial/${b.partner_clinics?.slug}?reserva=${b.id}#agendar`;
    const r = await fetch("https://api.mercadopago.com/checkout/preferences", {
      method: "POST",
      headers: { Authorization: `Bearer ${i.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        items: [mpItem("presencial", description, amount, 1, { category_id: "services", description: "Atendimento presencial em clínica parceira." })],
        payer: { name: payer.first_name, surname: payer.last_name, email, ...(payer.identification ? { identification: payer.identification } : {}) },
        // Uma parcela e sem boleto: o valor cobrado é o anunciado e a resposta sai na hora.
        payment_methods: { excluded_payment_types: [{ id: "ticket" }, { id: "atm" }, { id: "bank_transfer" }], installments: 1 },
        binary_mode: true,
        back_urls: { success: back, pending: back, failure: back },
        auto_return: "approved",
        expires: true,
        expiration_date_to: new Date(deadline - 3 * 3_600_000).toISOString().replace("Z", "-03:00"),
        statement_descriptor: FALLBACK_DESCRIPTOR,
        external_reference: `${CLINIC_REF}${b.id}`,
        notification_url: `${i.supabaseUrl}/functions/v1/mercadopago-webhook`,
        metadata: { type: "clinic_booking", user_id: i.userId },
      }),
    });
    const pref = await r.json().catch(() => ({}));
    if (!r.ok || !pref?.init_point) {
      console.error("[clinic-booking] cartão falhou", r.status, pref?.error);
      return { status: 502, body: { error: "Não foi possível abrir o pagamento com cartão. Tente de novo ou pague com Pix." } };
    }
    inBackground(notifyAdmin(sb, b, "pending_payment"));
    return { status: 200, body: { success: true, init_point: pref.init_point, code: b.code } };
  }
  if (b.qr_code && b.payment_id) return pix(b.qr_code, b.qr_code_base64, b.payment_id);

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
      payer,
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

  const method = paymentMethodLabel(payment.payment_type_id, payment.payment_method_id);
  // Só sai de pendente (ou cancelado por prazo); aviso repetido do Mercado Pago não muda nada.
  const confirm = (status: string) =>
    sb.from("clinic_bookings")
      .update({ status, payment_id: paymentId, payment_method: method, paid_at: new Date().toISOString() })
      .eq("id", id).in("status", ["pending_payment", "cancelled"]).select("id");
  let outcome: ClinicNotice = "paid";
  let r = await confirm("paid");
  if (r.error?.code === "23505") {
    outcome = "paid_conflict";
    r = await confirm("paid_conflict");
  }
  if (r.error) throw new Error(`clinic_booking_confirm:${r.error.code}`);
  if (!r.data?.length) {
    // Pagou no Pix e no cartão: o segundo pagamento precisa ser devolvido.
    if (["paid", "done"].includes(b.status) && b.payment_id && b.payment_id !== paymentId) inBackground(notifyAdmin(sb, b, "paid_twice"));
    return "already_processed";
  }

  inBackground(notifyAdmin(sb, b, outcome));
  if (outcome === "paid") {
    inBackground(sendReceipt(sb, { ...b, payment_id: paymentId, payment_method: method }));
  }
  return outcome;
}
