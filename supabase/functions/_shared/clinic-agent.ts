// Agente de WhatsApp de cada clínica parceira: conecta o número, responde pacientes e envia o relatório.
// Roda dentro de brisa-whatsapp-qr (o projeto está no teto de 100 funções); clinic-agent-provision expõe o mesmo código.
import { createClient } from "npm:@supabase/supabase-js@2";
import { getCallerUserId, isAdmin } from "./admin-auth.ts";
import { claimBrisaInbound } from "./brisa-inbound-claim.ts";
import {
  buildAgentPrompt, buildDailyReport, clinicLink, decideReply, fallbackAnswer, safeAnswer,
} from "./clinic-agent-reply.ts";
import { callGeminiApiWithFallback, GEMINI_PRIMARY_MODEL } from "./gemini.ts";
import { requireServiceAuth } from "./service-auth.ts";
import {
  WHATSAPP_VOICE_MAX, googleNeuralSpeech, isWhatsAppVoiceSafe, loadVoiceConfig, removeGreetingName, speechSafeText, voiceForAgent,
} from "./google-tts.ts";
import { geminiSpeech } from "./brisa-clinic-voice.ts";

const SB_URL = Deno.env.get("SUPABASE_URL") || "";
const SB_ANON = Deno.env.get("SUPABASE_ANON_KEY") || "";
const SB_SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const GEMINI = Deno.env.get("GEMINI_API_KEY") || Deno.env.get("GOOGLE_GENERATIVE_AI_API_KEY") || "";
const EVO_KEY = Deno.env.get("EVOLUTION_API_KEY") || "";
const EVO_BASE = (() => {
  const u = (Deno.env.get("EVOLUTION_API_URL") || "").trim().replace(/\/+$/, "");
  return u && !/^https?:\/\//.test(u) ? `https://${u}` : u;
})();
/** Número principal da Enfª Brisa da plataforma: não pode ser conectado aqui para não derrubar o atendimento geral. */
const RESERVED = [Deno.env.get("BRISA_WHATSAPP"), "5511987131241"]
  .map((p) => (p || "").replace(/\D/g, "").slice(-8)).filter(Boolean);

const ACTIONS = ["provision_number", "clinic_status", "disconnect_number", "send_daily_report", "run_due_daily_reports"];
const DAY = 24 * 3_600_000;
const FUNCTION = "brisa-whatsapp-qr";

const svc = () => createClient(SB_URL, SB_SERVICE, { auth: { persistSession: false } });
type Sb = ReturnType<typeof svc>;

async function evo(method: string, path: string, body?: unknown): Promise<{ ok: boolean; status: number; data: any }> {
  if (!EVO_BASE || !EVO_KEY) return { ok: false, status: 0, data: null };
  try {
    const r = await fetch(`${EVO_BASE}${path}`, {
      method, headers: { apikey: EVO_KEY, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(30_000),
    });
    return { ok: r.ok, status: r.status, data: await r.json().catch(() => null) };
  } catch {
    return { ok: false, status: 0, data: null };
  }
}

const brPhone = (raw: unknown) => {
  const d = String(raw ?? "").replace(/\D/g, "");
  const full = d.length <= 11 ? `55${d}` : d;
  return /^55\d{10,11}$/.test(full) ? full : "";
};
const todaySP = (offset = 0) => new Date(Date.now() + offset * DAY).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const hourSP = () => Number(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo", hour: "2-digit", hourCycle: "h23" }));
const startOfTodaySP = () => `${todaySP()}T00:00:00-03:00`;

async function contactCode(secret: string, jid: string): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${secret}:${jid}`));
  return [...new Uint8Array(h)].slice(0, 10).map((b) => b.toString(16).padStart(2, "0")).join("");
}

const log = (sb: Sb, clinic_id: string, event_type: string, summary: string, metadata: Record<string, unknown> = {}) =>
  sb.from("clinic_agent_logs").insert({ clinic_id, event_type, summary, metadata });

async function connectionState(instance: string): Promise<"connected" | "qr_pending" | "disconnected"> {
  const r = await evo("GET", `/instance/connectionState/${encodeURIComponent(instance)}`);
  const s = r.data?.instance?.state ?? r.data?.state;
  return s === "open" ? "connected" : s === "connecting" ? "qr_pending" : "disconnected";
}

const sendText = (instance: string, number: string, text: string) =>
  evo("POST", `/message/sendText/${encodeURIComponent(instance)}`, { number, text });

/**
 * Nota de voz da agente da clínica (voz neural do Google) depois do texto, só com a chave do admin
 * ligada e só para resposta curta sem termo clínico. Falha aqui nunca afeta o texto já enviado.
 */
async function sendVoiceNote(instance: string, number: string, text: string, agentName: string) {
  try {
    const cfg = await loadVoiceConfig();
    if (!cfg.whatsapp || !isWhatsAppVoiceSafe(text)) return;
    const spoken = speechSafeText(removeGreetingName(text), WHATSAPP_VOICE_MAX);
    const voice = voiceForAgent(agentName);
    // Voz do Google; sem ela, a voz humana do Gemini (WAV). Sem nenhuma, fica só o texto.
    const out = await googleNeuralSpeech(spoken, voice, "MP3")
      ?? await geminiSpeech(spoken, Deno.env.get("GOOGLE_GENERATIVE_AI_API_KEY") || Deno.env.get("GEMINI_API_KEY") || "", voice);
    if (!out) return;
    await evo("POST", `/message/sendWhatsAppAudio/${encodeURIComponent(instance)}`, { number, audio: out.audio, delay: 1200, encoding: true });
  } catch { /* o texto já foi entregue */ }
}

async function provision(sb: Sb, clinic: any, agent: any, rawPhone: unknown) {
  const phone = brPhone(rawPhone);
  if (!phone) return { status: 400, body: { error: "Confira o número: DDD e telefone." } };
  if (RESERVED.includes(phone.slice(-8))) return { status: 400, body: { error: "Este número já é usado pela plataforma. Use o WhatsApp da clínica." } };
  if (!EVO_BASE || !EVO_KEY) return { status: 503, body: { error: "O servidor de WhatsApp não está configurado." } };

  const instance = agent.evolution_instance_name || `clinic_${clinic.slug}_${agent.id.slice(0, 8)}`;
  if (agent.evolution_instance_name && agent.agent_whatsapp_phone !== phone) {
    await evo("DELETE", `/instance/logout/${encodeURIComponent(instance)}`); // trocou de número
  } else if (agent.evolution_instance_name && (await connectionState(instance)) === "connected") {
    await sb.from("clinic_ai_agents").update({ connection_status: "connected" }).eq("id", agent.id);
    return { status: 200, body: { ok: true, connection_status: "connected" } };
  }

  const { error } = await sb.from("clinic_ai_agents")
    .update({ agent_whatsapp_phone: phone, evolution_instance_name: instance, updated_at: new Date().toISOString() }).eq("id", agent.id);
  if (error) return { status: 409, body: { error: error.code === "23505" ? "Este número já está em outra clínica." : "Não foi possível salvar o número." } };

  const webhook = {
    enabled: true, url: `${SB_URL}/functions/v1/${FUNCTION}?clinic_agent=${agent.id}`, byEvents: false, base64: false,
    headers: { apikey: SB_ANON, "x-clinic-secret": agent.webhook_secret }, events: ["MESSAGES_UPSERT", "CONNECTION_UPDATE"],
  };
  const created = await evo("POST", "/instance/create", {
    instanceName: instance, integration: "WHATSAPP-BAILEYS", qrcode: true, groupsIgnore: true, rejectCall: false, readMessages: false, webhook,
  });
  // Sem o nosso webhook confirmado, o número não é conectado.
  const hook = await evo("POST", `/webhook/set/${encodeURIComponent(instance)}`, { webhook });
  if (!hook.ok) {
    console.error("[clinic-agent] webhook", created.status, hook.status);
    await sb.from("clinic_ai_agents").update({ connection_status: "error" }).eq("id", agent.id);
    return { status: 502, body: { error: "O servidor de WhatsApp não respondeu. Tente de novo." } };
  }
  let qr = created.data?.qrcode?.base64 as string | undefined;
  if (!qr) {
    const conn = await evo("GET", `/instance/connect/${encodeURIComponent(instance)}`);
    qr = conn.data?.base64 ?? conn.data?.qrcode?.base64;
  }
  if (!qr) return { status: 502, body: { error: "Não foi possível gerar o QR Code agora. Tente de novo." } };
  await sb.from("clinic_ai_agents").update({ connection_status: "qr_pending" }).eq("id", agent.id);
  await log(sb, clinic.id, "qr_generated", "QR Code gerado para conectar o WhatsApp");
  return { status: 200, body: { ok: true, connection_status: "qr_pending", qr_data_url: qr.startsWith("data:") ? qr : `data:image/png;base64,${qr}` } };
}

async function countLogs(sb: Sb, clinicId: string, event: string): Promise<number> {
  const { count } = await sb.from("clinic_agent_logs").select("id", { count: "exact", head: true })
    .eq("clinic_id", clinicId).eq("event_type", event).gte("created_at", startOfTodaySP());
  return count ?? 0;
}

async function dailyReport(sb: Sb, clinic: any, day = todaySP(), label = "hoje"): Promise<string | null> {
  const { data, error } = await sb.rpc("clinic_performance", { _clinic: clinic.id, _from: day, _to: day });
  if (error) { console.error("[clinic-agent] performance", error.code); return null; }
  return buildDailyReport(clinic.name, label, data, await countLogs(sb, clinic.id, "patient_inquiry"), await countLogs(sb, clinic.id, "appointment_link_sent"));
}

async function sendReport(sb: Sb, clinic: any, agent: any) {
  const text = await dailyReport(sb, clinic);
  if (!text) return { status: 502, body: { error: "Não foi possível montar o relatório agora." } };
  const phone = brPhone(agent.daily_report_phone);
  if (!phone || !agent.evolution_instance_name || (await connectionState(agent.evolution_instance_name)) !== "connected") {
    return { status: 200, body: { ok: true, sent: false, preview: text } };
  }
  const r = await sendText(agent.evolution_instance_name, phone, text);
  if (r.ok) await log(sb, clinic.id, "daily_report_sent", "Relatório do dia enviado");
  return { status: 200, body: { ok: true, sent: r.ok, preview: text } };
}

/** Para o agendador (ainda não ativado): uma vez por dia, na hora escolhida por cada clínica. */
async function runDueReports(sb: Sb) {
  const { data } = await sb.from("clinic_ai_agents").select("*, partner_clinics(*)")
    .eq("is_active", true).eq("daily_report_hour", hourSP()).not("daily_report_phone", "is", null).not("evolution_instance_name", "is", null);
  let sent = 0;
  for (const a of data ?? []) {
    if (await countLogs(sb, a.clinic_id, "daily_report_sent")) continue;
    if ((await sendReport(sb, a.partner_clinics, a)).body.sent) sent++;
  }
  return { status: 200, body: { ok: true, sent } };
}

async function aiAnswer(agent: any, clinic: any, text: string, instance: string, jid: string): Promise<string> {
  if (!GEMINI) return fallbackAnswer(clinic);
  const past = await evo("POST", `/chat/findMessages/${encodeURIComponent(instance)}`, { where: { key: { remoteJid: jid } }, limit: 8, page: 1 });
  const history = (past.data?.messages?.records ?? [])
    .map((m: any) => ({ me: m.key?.fromMe, t: m.messageTimestamp, text: String(m.message?.conversation ?? m.message?.extendedTextMessage?.text ?? "").slice(0, 300) }))
    .filter((m: any) => m.text).sort((a: any, b: any) => a.t - b.t)
    .map((m: any) => `${m.me ? "Assistente" : "Pessoa"}: ${m.text}`).join("\n");
  const r = await callGeminiApiWithFallback(GEMINI, {
    systemInstruction: { parts: [{ text: buildAgentPrompt(agent, clinic) }] },
    contents: [{ role: "user", parts: [{ text: `${history ? `Conversa recente:\n${history}\n\n` : ""}Mensagem recebida: ${text.slice(0, 1000)}` }] }],
  }, GEMINI_PRIMARY_MODEL);
  const raw = (r.data?.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? "").join("");
  return safeAnswer(raw, clinic) ?? fallbackAnswer(clinic);
}

async function inbound(sb: Sb, agentId: string, req: Request): Promise<void> {
  const { data: agent } = await sb.from("clinic_ai_agents").select("*, partner_clinics(*)").eq("id", agentId).maybeSingle();
  if (!agent || req.headers.get("x-clinic-secret") !== agent.webhook_secret) return;
  const body = await req.json().catch(() => null);
  const instance = agent.evolution_instance_name as string;
  if (!body || body.instance !== instance) return;

  if (body.event === "connection.update") {
    const state = body.data?.state;
    const status = state === "open" ? "connected" : state === "close" ? "disconnected" : null;
    if (status && status !== agent.connection_status) {
      await sb.from("clinic_ai_agents").update({ connection_status: status }).eq("id", agentId);
      await log(sb, agent.clinic_id, status, status === "connected" ? "WhatsApp da clínica conectado" : "WhatsApp da clínica desconectado");
    }
    return;
  }
  if (body.event !== "messages.upsert") return;

  const m = Array.isArray(body.data) ? body.data[0] : body.data;
  const jid = String(m?.key?.remoteJid ?? "");
  const realJid = String(m?.key?.remoteJidAlt ?? jid);
  if (!jid || /@g\.us|@broadcast|@newsletter/.test(jid)) return;
  if (Date.now() / 1000 - Number(m.messageTimestamp || 0) > 600) return; // histórico baixado ao conectar

  const phone = realJid.split("@")[0].split(":")[0].replace(/\D/g, "");
  const contact = await contactCode(agent.webhook_secret, phone);
  if (m.key.fromMe) {
    // A recepção respondeu pelo celular: o assistente fica quieto com essa pessoa por 24 horas.
    if (m.source === "android" || m.source === "ios") await log(sb, agent.clinic_id, "human_takeover", "A equipe assumiu uma conversa", { contact });
    return;
  }
  if (!agent.is_active) return;
  if (await claimBrisaInbound(sb, `${instance}:${m.key.id}`, jid) !== "claimed") return;

  const clinic = agent.partner_clinics;
  const text = String(m.message?.conversation ?? m.message?.extendedTextMessage?.text ?? "").trim();
  const reply = (t: string) => sendText(instance, phone.length > 13 ? jid : phone, t);

  // Telefone da direção: comandos internos. Só totais, nunca nome de paciente.
  const report = brPhone(agent.daily_report_phone);
  if (report && phone.slice(-8) === report.slice(-8)) {
    if (!/relat|resumo|agenda|desempenho/i.test(text)) return;
    const tomorrow = /amanh/i.test(text);
    const r = await dailyReport(sb, clinic, todaySP(tomorrow ? 1 : 0), tomorrow ? "amanhã" : "hoje");
    if (r) await reply(r);
    return;
  }

  const { data: recent, error } = await sb.from("clinic_agent_logs").select("event_type, created_at").eq("clinic_id", agent.clinic_id)
    .eq("metadata->>contact", contact).gte("created_at", new Date(Date.now() - 365 * DAY).toISOString()).order("created_at", { ascending: false }).limit(60);
  if (error) return; // sem saber se a pessoa pediu para sair, não responde
  if (recent.some((r: any) => r.event_type === "opt_out")) return;
  const last24 = recent.filter((r: any) => Date.now() - new Date(r.created_at).getTime() < DAY);
  if (last24.some((r: any) => r.event_type === "human_takeover") || last24.filter((r: any) => r.event_type === "patient_inquiry").length >= 25) return;

  const d = decideReply(text, { senderName: m.pushName, isAudio: Boolean(m.message?.audioMessage), clinic });
  if (d.kind === "silent") return;
  let answer = d.kind === "ai" ? await aiAnswer(agent, clinic, text, instance, jid) : d.text;
  if (d.kind === "ai" && !last24.some((r: any) => r.event_type === "patient_inquiry") && !/assistente virtual/i.test(answer)) {
    answer = `Olá! Sou ${agent.agent_name}, assistente virtual da ${clinic.name}.\n${answer}`;
  }
  if (!(await reply(answer)).ok) {
    await log(sb, agent.clinic_id, "send_failed", "Uma resposta não pôde ser enviada", { contact });
    return;
  }
  await log(sb, agent.clinic_id, "patient_inquiry", "Mensagem de paciente respondida", { contact });
  if (d.kind === "ai") await sendVoiceNote(instance, phone.length > 13 ? jid : phone, answer, String(agent.agent_name ?? ""));
  if (d.kind === "opt_out") await log(sb, agent.clinic_id, "opt_out", "Um contato pediu para não receber mensagens", { contact });
  if (d.kind === "emergency") await log(sb, agent.clinic_id, "emergency", "Possível emergência: pessoa orientada a ligar 192", { contact });
  if (d.kind === "handoff") await log(sb, agent.clinic_id, "human_takeover", "Um paciente pediu para falar com a equipe", { contact });
  if (answer.includes(clinicLink(clinic))) await log(sb, agent.clinic_id, "appointment_link_sent", "Link de agendamento enviado", { contact });
}

/** Devolve null quando o pedido não é da rede de clínicas (segue o fluxo normal da função). */
export async function handleClinicAgent(req: Request, cors: Record<string, string>): Promise<Response | null> {
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

  const agentId = new URL(req.url).searchParams.get("clinic_agent");
  if (agentId) {
    if (!/^[0-9a-f-]{36}$/i.test(agentId)) return json({ ok: false }, 400);
    const copy = new Request(req.url, { method: "POST", headers: req.headers, body: await req.text() });
    const task = inbound(svc(), agentId, copy).catch((e) => console.error("[clinic-agent] inbound", (e as Error).message));
    // deno-lint-ignore no-explicit-any
    const rt = (globalThis as any).EdgeRuntime;
    if (rt?.waitUntil) rt.waitUntil(task); else await task;
    return json({ ok: true });
  }

  const body = await req.clone().json().catch(() => ({}));
  const action = String(body?.action ?? "");
  if (!ACTIONS.includes(action)) return null;
  const sb = svc();

  if (action === "run_due_daily_reports") {
    const denied = requireServiceAuth(req, cors);
    if (denied) return denied;
    const r = await runDueReports(sb);
    return json(r.body, r.status);
  }

  const uid = await getCallerUserId(req);
  if (!uid) return json({ error: "Entre na sua conta." }, 401);
  const clinicId = String(body.clinic_id ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(clinicId)) return json({ error: "Clínica inválida." }, 400);
  const { data: member } = await sb.from("clinic_members").select("clinic_id").eq("clinic_id", clinicId).eq("user_id", uid).maybeSingle();
  if (!member && !(await isAdmin(uid))) return json({ error: "Sem acesso a esta clínica." }, 403);
  const { data: clinic } = await sb.from("partner_clinics").select("*").eq("id", clinicId).maybeSingle();
  if (!clinic) return json({ error: "Clínica não encontrada." }, 404);
  await sb.from("clinic_ai_agents").upsert({ clinic_id: clinicId }, { onConflict: "clinic_id", ignoreDuplicates: true });
  const { data: agent } = await sb.from("clinic_ai_agents").select("*").eq("clinic_id", clinicId).maybeSingle();
  if (!agent) return json({ error: "Agente indisponível." }, 503);

  if (action === "provision_number") {
    const r = await provision(sb, clinic, agent, body.agent_whatsapp_phone);
    return json(r.body, r.status);
  }
  if (action === "send_daily_report") {
    const r = await sendReport(sb, clinic, agent);
    return json(r.body, r.status);
  }
  if (action === "disconnect_number" && agent.evolution_instance_name) {
    await evo("DELETE", `/instance/logout/${encodeURIComponent(agent.evolution_instance_name)}`);
  }
  const status = agent.evolution_instance_name ? await connectionState(agent.evolution_instance_name) : "disconnected";
  await sb.from("clinic_ai_agents").update({ connection_status: status }).eq("id", agent.id);
  return json({ ok: true, connection_status: status });
}
