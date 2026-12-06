import { getCallerUserId, isAdmin } from "../_shared/admin-auth.ts";
import { requireServiceAuth } from "../_shared/service-auth.ts";
import { authenticateCronRequest } from "../_shared/cron-auth.ts";
import { doctorPlan, DOCTOR_PRO_TOOLS, proToolsForPlan } from "../_shared/doctor-plans.ts";
import { notifyRecipientOnce } from "../_shared/payment-notify.ts";
import { buildStandardDoctorWelcome } from "./standard-welcome.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const EVO_URL = (Deno.env.get("EVOLUTION_API_URL") || Deno.env.get("EVOLUTION_URL_VPS") || "https://whatsapp.plantayraiz.com.br").replace(/\/$/, "");
const EVO_KEY = Deno.env.get("EVOLUTION_API_KEY") || Deno.env.get("EVOLUTION_API_KEY_VPS") || "";
const EVO_INSTANCE = Deno.env.get("EVOLUTION_INSTANCE") || Deno.env.get("EVOLUTION_INSTANCE_NAME") || "plantayraiz";
const ADMIN_PHONE = Deno.env.get("ADMIN_WHATSAPP") || "5511991363154"; // Dr. Edilson / Adm

async function sendWhatsApp(to: string, message: string) {
  const cleanPhone = to.replace(/\D/g, "");
  if (!cleanPhone) return null;
  const endpoint = `${EVO_URL}/message/sendText/${EVO_INSTANCE}`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: EVO_KEY,
    },
    body: JSON.stringify({
      number: cleanPhone,
      text: message,
    }),
  });
  const body = await res.text();
  console.log(`[sendWhatsApp] To: ${cleanPhone} | Status: ${res.status}`);
  return { status: res.status, body };
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const payload = await req.json();
    let welcomeUserId = payload.doctorUserId;
    let { phone, fullName, email, crm, planTier = "vip", actionType = "welcome_vip", renewalLink } = payload;
    // Only service/admin callers may choose recipient/action; a signed-in doctor gets only their own welcome.
    const managedCron = Boolean(Deno.env.get("LOVABLE_CRON_SECRET")) && authenticateCronRequest(req) === null;
    if (!managedCron && requireServiceAuth(req, corsHeaders) !== null) {
      const uid = await getCallerUserId(req);
      if (!uid) {
        return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      if (!(await isAdmin(uid))) {
        const svc = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
        const { data: prof } = await svc.from("profiles").select("phone, full_name").eq("id", uid).maybeSingle();
        const { data: doc } = await svc.from("doctors").select("crm, plan_tier").eq("user_id", uid).maybeSingle();
        if (!doc || !prof?.phone) {
          return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
        }
        const { data: once } = await svc.rpc("check_edge_rate_limit", { p_bucket: "doctor-welcome", p_key: uid, p_max_hits: 1, p_window_seconds: 86400 });
        if (once === false) {
          return new Response(JSON.stringify({ ok: true, skipped: "already_sent" }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
        }
        phone = prof.phone; fullName = prof.full_name || fullName; crm = doc.crm; email = undefined;
        actionType = "welcome_standard"; planTier = doc?.plan_tier || "vip"; renewalLink = undefined;
        welcomeUserId = uid;
      }
    }

    // Service/admin may target a doctor by user id; phone is read server-side.
    if (payload.doctorUserId && !phone) {
      const svc = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
      const { data: prof } = await svc.from("profiles").select("phone, full_name").eq("id", payload.doctorUserId).maybeSingle();
      const { data: doc } = await svc.from("doctors").select("crm").eq("user_id", payload.doctorUserId).maybeSingle();
      phone = prof?.phone; fullName = prof?.full_name || fullName; crm = doc?.crm || crm;
    }

    const { formatDoctorAddressing } = await import("../_shared/whatsapp-outreach-guard.mjs");
    const addressing = formatDoctorAddressing({
      name: String(fullName || ""),
      crm: String(crm || ""),
      crmState: String(payload.crmState || payload.crm_state || ""),
      councilType: String(payload.councilType || payload.council_type || ""),
      email: String(email || ""),
    });
    if (!addressing.allowed) {
      return new Response(JSON.stringify({ ok: true, skipped: `blocked_pj_or_non_doctor:${addressing.reason}` }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    const doctorSalutation = addressing.salutation || addressing.cleanName || "Colega";

    console.log(`[VIP Lifecycle] action=${actionType} sent`);

    let doctorMsg = "";
    let adminMsg = "";

    if (actionType === "welcome_standard") {
      if (typeof welcomeUserId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(welcomeUserId)) {
        return new Response(JSON.stringify({ error: "Informe doctorUserId válido para boas-vindas." }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      const url = Deno.env.get("SUPABASE_URL");
      const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
      if (!url || !key) throw new Error("Serviço indisponível");
      const svc = createClient(url, key);
      const { data: profile, error: profileError } = await svc.from("profiles").select("full_name, phone").eq("id", welcomeUserId).maybeSingle();
      const { data: doctor, error: doctorError } = await svc.from("doctors").select("id, crm, crm_state").eq("user_id", welcomeUserId).maybeSingle();
      if (profileError || doctorError || !profile?.phone || !doctor) {
        return new Response(JSON.stringify({ error: "Cadastro profissional ou WhatsApp indisponível." }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      const target = formatDoctorAddressing({ name: profile.full_name || "", crm: doctor.crm, crmState: doctor.crm_state || "", councilType: "CRM" });
      if (!target.allowed) return new Response(JSON.stringify({ error: "Cadastro não elegível." }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      const text = buildStandardDoctorWelcome(target.salutation || target.cleanName || "Colega", doctor.id);
      const noticeKey = `doctor-standard-welcome:${doctor.id}`;
      const doctorNotified = await notifyRecipientOnce(svc, { key: noticeKey, phone: profile.phone, text, service: "doctor_onboarding" });
      const { data: notice } = await svc.from("payment_notify_log").select("status").eq("external_reference", noticeKey).maybeSingle();
      const confirmed = doctorNotified || notice?.status === "sent";
      // In-app onboarding is independent of WhatsApp acceptance; never claim delivery in its text.
      if (notice) {
        const { data: existing, error: readError } = await svc.from("notifications").select("id").eq("user_id", welcomeUserId).eq("title", "Boas-vindas à Planta y Raiz").limit(1);
        if (!readError && existing?.length === 0) {
          const { error: notificationError } = await svc.from("notifications").insert({ user_id: welcomeUserId, type: "info", title: "Boas-vindas à Planta y Raiz", message: text, action_url: "/consultorio" });
          if (notificationError) console.error("[doctor-welcome] Falha ao registrar aviso interno", notificationError.code);
        }
      }
      return new Response(JSON.stringify({ success: confirmed, actionType, doctorNotified: confirmed, skipped: confirmed && !doctorNotified ? "already_sent" : undefined, noticeStatus: notice?.status || "unavailable" }), { status: confirmed ? 200 : 502, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    } else if (actionType === "vip_expired") {
      doctorMsg = `Olá, ${doctorSalutation}!

Identificamos que a vigência do seu Plano Médico VIP na Planta y Raiz encerrou sua competência mensal.

Para manter sua prioridade no rodízio de pacientes, destaque na vitrine médica e acesso às ferramentas de IA (Copiloto Clínico, Assistente Jurídico e Escriba) — mantendo o repasse de 93% de cada consulta via PIX (taxa fixa de 7%) — renove quando desejar:
👉 ${renewalLink || "https://www.plantayraiz.com.br/precos"}

🛡️ *Seus Prontuários e Pacientes Estão Seguros:*
Conforme as normas do CFM e a política de segurança da Planta y Raiz (Bezerra Med Soluções Integradas Ltda.), o histórico de seus pacientes e prontuários permanece 100% íntegro e arquivado de forma confidencial.

Equipe de Gestão Médica | Planta y Raiz`;

      adminMsg = `🚨 *AVISO PLANO VENCIDO — PLANTA Y RAIZ*
Médico: ${doctorSalutation}
CRM: ${crm || "N/A"}
Telefone: ${phone}
Status: VIP expirado. Mensagem de regularização enviada via WhatsApp.`;

    } else {
      const plan = doctorPlan(planTier);
      const tools = proToolsForPlan(plan.key).map((t) => `   • ${DOCTOR_PRO_TOOLS[t].title}`).join("\n");
      doctorMsg = `🌟 *BEM-VINDO(A) AO PLANO MÉDICO ${plan.name.toUpperCase()}!*

Prezado(a) ${doctorSalutation}${crm ? ` (CRM ${crm})` : ""},

Sua assinatura do *Plano ${plan.name}* (R$ ${plan.priceBrl.toLocaleString("pt-BR")}/mês) está ativa na Planta y Raiz.

👑 *O QUE SEU PLANO LIBERA:*
1. 🚦 *Prioridade na fila de consultas:* nível ${plan.queueRank} de 6 — planos maiores recebem a oferta do paciente antes.
2. 🧠 *Copiloto Clínico (PubMed):* até ${plan.limits.copiloto} consultas por dia.
3. ⚖️ *Assistente Jurídico:* até ${plan.limits.juridico} perguntas por dia.
4. 🎙️ *Escriba de consulta:* até ${plan.limits.escriba} trechos de áudio/SOAP por dia.
${tools ? `5. 🧰 *Ferramentas exclusivas* (até ${plan.limits.pro} usos por dia):\n${tools}\n` : ""}
Além disso: prontuário com CID-10, receitas assinadas, lembretes automáticos, lista de espera, painel financeiro e vídeo HD (taxa fixa de 7% em todas as consultas).

Para acessar seu Consultório Virtual:
👉 https://www.plantayraiz.com.br/consultorio

Enfª Brisa (assistente virtual) | Gestão & Relacionamento Médico
🌿 Planta y Raiz`;

      adminMsg = `🩺 *Novo médico ativado — plano ${doctorPlan(planTier).name}*
Médico: ${doctorSalutation}
CRM: ${crm || "N/A"}
WhatsApp: ${phone}
Plano: ${doctorPlan(planTier).name} (R$ ${doctorPlan(planTier).priceBrl.toLocaleString("pt-BR")}/mês)
Prioridade na fila: nível ${doctorPlan(planTier).queueRank} de 6.`;
    }

    // 1. Envia WhatsApp para o médico (se informado telefone)
    let doctorDispatch = null;
    if (phone) {
      doctorDispatch = await sendWhatsApp(phone, doctorMsg);
    }

    // 2. Envia WhatsApp no celular do Dr. Edilson / Admin apenas se houver telefone real do médico notificado
    let adminDispatch = null;
    if (ADMIN_PHONE && phone && String(phone).trim().length >= 8) {
      adminDispatch = await sendWhatsApp(ADMIN_PHONE, adminMsg);
    }

    return new Response(
      JSON.stringify({
        success: true,
        actionType,
        doctorNotified: Boolean(doctorDispatch?.status === 200 || doctorDispatch?.status === 201),
        adminNotified: Boolean(adminDispatch?.status === 200 || adminDispatch?.status === 201),
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      },
    );
  } catch (error: any) {
    console.error("[send-doctor-welcome-whatsapp error]", error);
    return new Response(JSON.stringify({ error: error.message }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 400,
    });
  }
});
