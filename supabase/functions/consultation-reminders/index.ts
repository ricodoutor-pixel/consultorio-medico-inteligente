/**
 * Lembretes automáticos das consultas por WhatsApp (cron a cada 10 minutos).
 * 24 h e 1 h antes das consultas agendadas e pagas; convite de retorno entre 30 e 35 dias após a conclusão.
 * Cada aviso sai uma única vez (notifyRecipientOnce, chave por consulta e tipo).
 * Aceita apenas o cron (x-cron-secret / LOVABLE_CRON_SECRET), service-role ou administrador.
 */
import { helpPendingClinicPix, remindClinicBookings, sendClinicDailySummaries } from "../_shared/clinic-booking.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { authenticateCronRequest } from "../_shared/cron-auth.ts";
import { getCallerUserId, isAdmin } from "../_shared/admin-auth.ts";
import { notifyRecipientOnce } from "../_shared/payment-notify.ts";
import {
  isPhoneOptedOut,
  listWhatsAppOptOutJids,
  normalizePhone,
} from "../_shared/whatsapp-suppression.ts";
import { resolveConsultationSku } from "../_shared/payment-catalog.ts";
import { runCheckoutRecovery, verifyMercadoPagoPending } from "../_shared/checkout-recovery.ts";
import {
  brasiliaParts,
  dailyAgendaDue,
  dailyAgendaKey,
  dailyAgendaText,
  reminderKey,
  reminderText,
  returnReminderDue,
  scheduledReminderDue,
  type ReminderKind,
  waitlistKey,
  waitlistText,
} from "../_shared/consultation-reminders.ts";

const SITE = "https://www.plantayraiz.com.br";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

interface Appt {
  id: string;
  patient_id: string;
  doctor_id: string | null;
  type: string;
  status: string;
  scheduled_at: string;
  completed_at: string | null;
  updated_at: string;
  notes: string | null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const bearer = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const ceoSecret = Deno.env.get("BRISA_CEO_SECRET_KEY");
  let allowed =
    (Boolean(serviceKey) && bearer === serviceKey) ||
    (Boolean(ceoSecret) && req.headers.get("x-cron-secret") === ceoSecret);
  if (!allowed && Deno.env.get("LOVABLE_CRON_SECRET")) allowed = authenticateCronRequest(req) === null;
  if (!allowed) {
    const caller = await getCallerUserId(req);
    allowed = Boolean(caller && (await isAdmin(caller)));
  }
  if (!allowed) return json({ error: "Unauthorized" }, 401);

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey);
  const scope = new URL(req.url).searchParams.get("scope");
  const clinicOnly = scope === "clinic";

  // Pix da Orientação não pago: ajuda única pelo WhatsApp (limite de 100 funções: roda aqui).
  if (scope === "checkout") {
    const token = Deno.env.get("MERCADO_PAGO_ACCESS_TOKEN");
    if (!token) return json({ error: "Recovery service is not configured" }, 503);
    let jids: string[];
    try {
      jids = await listWhatsAppOptOutJids(sb);
    } catch {
      return json({ error: "Unable to verify WhatsApp suppression" }, 503);
    }
    const result = await runCheckoutRecovery({
      sb,
      now: new Date(),
      optOutJids: jids,
      verifyPayment: (id, ref, amount) => verifyMercadoPagoPending(id, ref, amount, token),
      notifyOnce: (input) => notifyRecipientOnce(sb, input),
    });
    return json({ ok: result.errors.length === 0, scope: "checkout", ...result });
  }
  let optOutJids: string[] | null = null;
  try {
    optOutJids = await listWhatsAppOptOutJids(sb);
  } catch {
    // Sem a lista de quem pediu SAIR, nada vai por WhatsApp; o lembrete da clínica segue só por e-mail.
    if (!clinicOnly) return json({ error: "Unable to verify WhatsApp suppression" }, 503);
  }

  const preferences = new Map<string, {
    optin_appointment: boolean;
    optin_appointment_at: string | null;
    optin_retention: boolean;
    optin_retention_at: string | null;
  } | null>();
  const preferenceErrors = new Set<string>();
  const getPreferences = async (phone: string) => {
    if (preferences.has(phone)) return preferences.get(phone);
    const { data, error } = await sb
      .from("whatsapp_preferences")
      .select("optin_appointment, optin_appointment_at, optin_retention, optin_retention_at")
      .eq("phone", phone)
      .maybeSingle();
    if (error) {
      preferenceErrors.add(phone);
      return null;
    }
    const value = data ?? null;
    preferences.set(phone, value);
    return value;
  };
  const isSuppressed = (phone: string) => optOutJids === null || isPhoneOptedOut(phone, optOutJids);
  const now = new Date();
  const errors: string[] = [];

  // Rede presencial: 24 h e 2 h antes, com o preparo. "?scope=clinic" roda só esta parte.
  let clinicSent = 0;
  try {
    clinicSent = await remindClinicBookings(sb, now, isSuppressed);
  } catch (e) {
    errors.push((e as Error).message);
  }
  // Acréscimos de 14/12: ajuda única com o Pix pendente e resumo das 19h para a equipe (só números).
  let clinicPixHelp = 0;
  let clinicSummaries = 0;
  if (optOutJids) {
    try {
      clinicPixHelp = await helpPendingClinicPix(sb, now, isSuppressed);
    } catch (e) {
      errors.push((e as Error).message);
    }
    try {
      clinicSummaries = await sendClinicDailySummaries(sb, now, isSuppressed);
    } catch (e) {
      errors.push((e as Error).message);
    }
  }
  if (clinicOnly) {
    return json({ whatsapp: optOutJids ? "ok" : "sem_lista_de_saida", ok: errors.length === 0, checked_at: now.toISOString(), clinic_sent: clinicSent, clinic_pix_help: clinicPixHelp, clinic_daily_summaries: clinicSummaries, errors });
  }

  const due: { appt: Appt; kind: ReminderKind }[] = [];

  // Consultas agendadas e pagas nas próximas 24 h (fora da sala de espera, que tem avisos próprios).
  const { data: upcoming, error: upErr } = await sb
    .from("appointments")
    .select("id, patient_id, doctor_id, type, status, scheduled_at, updated_at, notes")
    .eq("payment_status", "paid")
    .in("status", ["scheduled", "confirmed"])
    .gt("scheduled_at", now.toISOString())
    .lte("scheduled_at", new Date(now.getTime() + 24 * 3_600_000).toISOString())
    .limit(200);
  if (upErr) errors.push(`upcoming: ${upErr.message}`);
  for (const a of (upcoming ?? []) as Appt[]) {
    if ((a.notes ?? "").includes("[FILA_REAGENDADA")) continue;
    const kind = scheduledReminderDue(a.scheduled_at, now);
    if (kind) due.push({ appt: a, kind });
  }

  // Retorno: somente consultas com conclusão registrada entre 30 e 35 dias atrás.
  const { data: done, error: doneErr } = await sb
    .from("appointments")
    .select("id, patient_id, doctor_id, type, status, scheduled_at, completed_at, updated_at, notes")
    .eq("payment_status", "paid")
    .eq("status", "completed")
    .gte("completed_at", new Date(now.getTime() - 35 * 24 * 3_600_000).toISOString())
    .lte("completed_at", new Date(now.getTime() - 30 * 24 * 3_600_000).toISOString())
    .limit(200);
  if (doneErr) errors.push(`returns: ${doneErr.message}`);
  for (const a of (done ?? []) as Appt[]) {
    if (a.completed_at && returnReminderDue(a.completed_at, now)) due.push({ appt: a, kind: "retorno30d" });
  }

  let sent = 0;
  let skipped = 0;
  for (const { appt, kind } of due) {
    const [{ data: profile }, { data: doctor }] = await Promise.all([
      sb.from("profiles").select("phone").eq("id", appt.patient_id).maybeSingle(),
      appt.doctor_id ? sb.from("doctors").select("user_id").eq("id", appt.doctor_id).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    const phone = normalizePhone(String(profile?.phone ?? ""));
    if (!phone || isSuppressed(phone)) {
      skipped++;
      continue;
    }
    if (kind === "retorno30d") {
      const preference = await getPreferences(phone);
      if (!preference?.optin_retention || !preference.optin_retention_at) {
        skipped++;
        continue;
      }
    } else {
      const preference = await getPreferences(phone);
      if (!preference?.optin_appointment || !preference.optin_appointment_at) {
        skipped++;
        continue;
      }
    }
    const { data: docProfile } = doctor?.user_id
      ? await sb.from("profiles").select("full_name").eq("id", doctor.user_id).maybeSingle()
      : { data: null };
    const sku = resolveConsultationSku(appt.type) ?? "consulta_video";
    const link =
      kind === "retorno30d"
        ? `${SITE}/dashboard`
        : `${SITE}/consulta/${sku}?appt=${appt.id}`;
    const ok = await notifyRecipientOnce(sb, {
      key: reminderKey(appt.id, kind),
      phone,
      text: reminderText(kind, { whenIso: appt.scheduled_at, link, doctorName: docProfile?.full_name ?? null }),
      service: "consulta_paciente",
    });
    if (ok) sent++;
  }

  // Lista de espera: avisa uma vez quando a agenda real do médico tem horário livre (este mês ou o próximo).
  const parts = brasiliaParts(now);
  let waitlistSent = 0;
  const { data: waiting, error: waitErr } = await sb
    .from("consultation_waitlist")
    .select("id, patient_id, doctor_id, modality")
    .eq("status", "waiting")
    .gte("created_at", new Date(now.getTime() - 60 * 24 * 3_600_000).toISOString())
    .order("created_at", { ascending: true })
    .limit(200);
  if (waitErr) errors.push(`waitlist: ${waitErr.message}`);
  const openByDoctor = new Map<string, boolean>();
  for (const w of (waiting ?? []) as { id: string; patient_id: string; doctor_id: string; modality: string }[]) {
    const cacheKey = `${w.doctor_id}:${w.modality}`;
    if (!openByDoctor.has(cacheKey)) {
      let open = false;
      for (const month of [parts.month, parts.nextMonth]) {
        const { data: days } = await sb.rpc("get_available_days", { p_doctor_id: w.doctor_id, p_month: month, p_modality: w.modality });
        if ((days ?? []).some((d: { has_available_slots?: boolean }) => d.has_available_slots)) {
          open = true;
          break;
        }
      }
      openByDoctor.set(cacheKey, open);
    }
    if (!openByDoctor.get(cacheKey)) continue;
    const [{ data: profile }, { data: doctor }] = await Promise.all([
      sb.from("profiles").select("phone").eq("id", w.patient_id).maybeSingle(),
      sb.from("doctors").select("user_id").eq("id", w.doctor_id).maybeSingle(),
    ]);
    const phone = normalizePhone(String(profile?.phone ?? ""));
    if (!phone || isSuppressed(phone)) continue;
    const { data: docProfile } = doctor?.user_id
      ? await sb.from("profiles").select("full_name").eq("id", doctor.user_id).maybeSingle()
      : { data: null };
    const ok = await notifyRecipientOnce(sb, {
      key: waitlistKey(w.id),
      phone,
      text: waitlistText(`${SITE}/agendamento?pro=${w.doctor_id}`, docProfile?.full_name ?? null),
      service: "consulta_paciente",
    });
    if (ok) waitlistSent++;
    await sb
      .from("consultation_waitlist")
      .update({ status: "notified", notified_at: now.toISOString() })
      .eq("id", w.id)
      .eq("status", "waiting");
  }

  // Resumo diário do médico às 7 h (Brasília): horários das consultas pagas de hoje, sem dados de pacientes.
  let agendaSent = 0;
  if (dailyAgendaDue(now)) {
    const dayStart = new Date(`${parts.date}T03:00:00.000Z`);
    const dayEnd = new Date(dayStart.getTime() + 24 * 3_600_000);
    const { data: today, error: todayErr } = await sb
      .from("appointments")
      .select("doctor_id, scheduled_at")
      .eq("payment_status", "paid")
      .in("status", ["scheduled", "confirmed"])
      .gte("scheduled_at", dayStart.toISOString())
      .lt("scheduled_at", dayEnd.toISOString())
      .not("doctor_id", "is", null)
      .order("scheduled_at", { ascending: true })
      .limit(500);
    if (todayErr) errors.push(`agenda: ${todayErr.message}`);
    const byDoctor = new Map<string, string[]>();
    for (const a of (today ?? []) as { doctor_id: string; scheduled_at: string }[]) {
      const time = new Date(a.scheduled_at).toLocaleTimeString("pt-BR", {
        timeZone: "America/Sao_Paulo",
        hour: "2-digit",
        minute: "2-digit",
      });
      byDoctor.set(a.doctor_id, [...(byDoctor.get(a.doctor_id) ?? []), time]);
    }
    for (const [doctorId, times] of byDoctor) {
      const { data: doctor } = await sb.from("doctors").select("user_id").eq("id", doctorId).maybeSingle();
      if (!doctor?.user_id) continue;
      const { data: docProfile } = await sb.from("profiles").select("phone, full_name").eq("id", doctor.user_id).maybeSingle();
      const phone = normalizePhone(String(docProfile?.phone ?? ""));
      if (!phone || isSuppressed(phone)) continue;
      const ok = await notifyRecipientOnce(sb, {
        key: dailyAgendaKey(doctorId, parts.date),
        phone,
        text: dailyAgendaText(times, `${SITE}/consultorio`, docProfile?.full_name ?? null),
        service: "consulta_medico",
      });
      if (ok) agendaSent++;
    }
  }

  return json({
    ok: errors.length === 0,
    checked_at: now.toISOString(),
    due: due.length,
    sent,
    skipped,
    waitlist_sent: waitlistSent,
    agenda_sent: agendaSent,
    clinic_sent: clinicSent,
    errors: [...errors, ...Array.from(preferenceErrors, () => "whatsapp_preferences: lookup failed")],
  });
});
