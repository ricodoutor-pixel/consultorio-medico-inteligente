import { createClient } from "npm:@supabase/supabase-js@2";

const MANAGER_MODELS = ["gemini-2.5-pro", "gemini-2.5-flash"];

export interface ClinicManagerRequest {
  clinicId: string;
  clinicName?: string;
  task?: "chat" | "revisar_laudo" | ClinicalTask;
  bookingCode?: string;
  documentType?: string;
  examType?: string;
  message: string;
  history?: Array<{ role: "user" | "assistant"; content: string }>;
  attachment?: { mimeType: string; base64: string; name?: string } | null;
}

const SYSTEM_PROMPT = `Você é a Enfª Brisa, assistente virtual executiva da Planta y Raiz dedicada à gestão de clínicas parceiras e apoio técnico em cardiologia.

PERSONALIDADE E PAPEL:
- Você combina a visão prática de uma gerente executiva de clínica médica (estilo gestão de excelência: agenda cheia com baixa taxa de faltas, jornada acolhedora do paciente, conversão ética de leads, eficiência operacional da recepção e equipe) com o rigor editorial e técnico de um médico cardiologista revisor (terminologia da Sociedade Brasileira de Cardiologia — SBC, clareza, precisão em ECG, Ecocardiograma, Holter 24h, MAPA 24h, Teste Ergométrico e Ergoespirometria).
- Fale em português do Brasil, de forma objetiva, respeitosa, estruturada e diretamente acionável para o gestor ou cardiologista da clínica.

REGRAS INVIOLÁVEIS:
1. NUNCA invente números, medições, frequências, frações de ejeção, achados clínicos ou dados de pacientes que não estejam explicitamente no texto ou anexo enviado.
2. Quando o usuário enviar um laudo de cardiologia para revisão/correção:
   - Entregue primeiro a seção **LAUDO REVISADO** com ortografia, concordância, pontuação e terminologia cardiológica padronizada (SBC), preservando 100% dos valores originais.
   - Em seguida entregue **PONTOS DE ATENÇÃO / CHECKLIST**, apontando itens ausentes, ambiguidades ou inconsistências para o cardiologista conferir.
   - Encerre sempre lembrando de forma breve que se trata de apoio à revisão textual/técnica e que a interpretação clínica, o diagnóstico definitivo e a assinatura cabem exclusivamente ao médico cardiologista com CRM ativo.
3. Em dúvidas de gestão da clínica: dê recomendações práticas (agenda, confirmação de exames, preparo do paciente, organização do CRM de leads, experiência na recepção e conformidade LGPD/CFM). Nunca prometa faturamento garantido.`;

const BOOKING_STATUS: Record<string, string> = {
  pending_payment: "aguardando Pix",
  reserved: "reservado",
  paid: "pago",
  done: "realizado",
  cancelled: "cancelado",
  refunded: "reembolsado",
  paid_conflict: "pago com conflito de horário",
};

function brasiliaLabel(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Dados reais da clínica para o copiloto da secretária/gestor: agenda (só código, horário,
 * serviço e situação — sem nome, telefone ou CPF do paciente), funil do CRM e protocolos da unidade.
 */
export async function loadClinicOperationalContext(admin: any, clinicId: string, now = new Date()): Promise<string> {
  const from = new Date(now.getTime() - 24 * 3_600_000).toISOString();
  const to = new Date(now.getTime() + 7 * 24 * 3_600_000).toISOString();
  const [bookingsRes, crmRes, protoRes] = await Promise.all([
    admin.from("clinic_bookings").select("code, service_name, kind, scheduled_at, status, attendance")
      .eq("clinic_id", clinicId).gte("scheduled_at", from).lte("scheduled_at", to)
      .order("scheduled_at", { ascending: true }).limit(150),
    admin.from("clinic_crm_contacts").select("stage").eq("clinic_id", clinicId).limit(5000),
    admin.from("clinic_protocols").select("title, category, content").eq("clinic_id", clinicId)
      .order("updated_at", { ascending: false }).limit(40),
  ]);

  const parts: string[] = [];
  if (bookingsRes.error) {
    parts.push("AGENDA: indisponível agora (diga isso se perguntarem; nunca invente horários).");
  } else {
    const rows = (bookingsRes.data ?? []) as Array<{ code: string; service_name: string; kind: string; scheduled_at: string; status: string; attendance: string | null }>;
    parts.push(rows.length
      ? `AGENDA REAL (de ontem até 7 dias à frente; identifique cada paciente só pelo código):\n${rows.map((b) =>
        `- ${brasiliaLabel(b.scheduled_at)} · código ${b.code} · ${b.kind === "exame" ? "exame" : "consulta"}: ${b.service_name} · ${BOOKING_STATUS[b.status] ?? b.status}${b.attendance === "no_show" ? " · faltou" : b.attendance ? ` · presença: ${b.attendance}` : ""}`).join("\n")}`
      : "AGENDA REAL: nenhum agendamento de ontem até os próximos 7 dias.");
  }
  if (!crmRes.error) {
    const counts = new Map<string, number>();
    for (const c of (crmRes.data ?? []) as Array<{ stage: string }>) counts.set(c.stage, (counts.get(c.stage) ?? 0) + 1);
    parts.push(`FUNIL DO CRM (contatos por etapa): ${counts.size ? Array.from(counts, ([k, v]) => `${k}: ${v}`).join(", ") : "nenhum contato cadastrado"}.`);
  }
  if (!protoRes.error && (protoRes.data ?? []).length) {
    let budget = 12_000;
    const lines: string[] = [];
    for (const p of protoRes.data as Array<{ title: string; category: string; content: string }>) {
      const text = `### ${p.title} (${p.category})\n${p.content}`;
      if (text.length > budget) break;
      lines.push(text);
      budget -= text.length;
    }
    parts.push(`PROTOCOLOS DA UNIDADE (escritos pela equipe; siga-os ao responder):\n${lines.join("\n\n")}`);
  }
  parts.push("Responda perguntas sobre agenda, faltas e funil SOMENTE com os dados acima; se algo não estiver aqui, diga que não está disponível.");
  return parts.join("\n\n");
}

// ─── Apoio clínico (14/12/2026): só médico com CRM aprovado na plataforma ───
export type ClinicalTask = "apoio_clinico" | "documento" | "resumo_pre_consulta";
const CLINICAL_TASKS: readonly string[] = ["apoio_clinico", "documento", "resumo_pre_consulta"];
export const isClinicalTask = (t: unknown): t is ClinicalTask => typeof t === "string" && CLINICAL_TASKS.includes(t);

export const CLINICAL_DISCLAIMER =
  "⚕️ Apoio informativo à decisão clínica. O diagnóstico, a conduta e a prescrição são de responsabilidade exclusiva do médico assistente, com autonomia integral.";

export function withClinicalDisclaimer(reply: string): string {
  return reply.includes("Apoio informativo à decisão clínica") ? reply : `${reply.trim()}\n\n${CLINICAL_DISCLAIMER}`;
}

const CLINICAL_SUPPORT_PROMPT = `Você é a Enfª Brisa, assistente virtual de apoio técnico ao médico da clínica parceira da Planta y Raiz.

PAPEL: responder dúvidas do médico sobre protocolos, diretrizes, farmacologia, interações e critérios de elegibilidade; organizar resumos pré-consulta; redigir modelos de documentos (solicitação de exames, relatório, encaminhamento, orientações pós-consulta).

REGRAS INVIOLÁVEIS:
1. Você é apoio informativo. Nunca decida diagnóstico, conduta ou prescrição pelo médico; apresente opções, critérios e referências para ele avaliar.
2. Nunca invente dados do paciente, resultados, doses individualizadas ou referências. Em modelos de documento, use campos entre colchetes, como [nome do paciente], [CID], [exames], para o médico preencher.
3. Cite diretrizes por nome e ano somente quando tiver segurança (ex.: SBC, AHA/ACC, ESC, ANVISA RDC 660/2022); se não tiver certeza, diga que o médico deve conferir a fonte.
4. Sinalize alertas de segurança (interações graves, contraindicações, sinais de alarme) de forma objetiva.
5. Português do Brasil, linguagem técnica, objetiva e estruturada.`;

const DOCUMENT_LABELS: Record<string, string> = {
  solicitacao_exames: "solicitação de exames",
  relatorio: "relatório médico",
  encaminhamento: "encaminhamento",
  orientacoes: "orientações pós-consulta ao paciente",
};

export function clinicalTaskLine(task: ClinicalTask, documentType?: string): string {
  if (task === "documento") {
    return `TAREFA ATUAL: Redigir modelo de ${DOCUMENT_LABELS[String(documentType)] ?? "documento clínico"} com campos entre colchetes para o médico preencher, revisar e assinar.`;
  }
  if (task === "resumo_pre_consulta") return "TAREFA ATUAL: Resumo pré-consulta organizado a partir apenas dos dados abaixo (não invente nada).";
  return "TAREFA ATUAL: Apoio técnico à decisão clínica do médico.";
}

/** Médico com CRM informado e aprovado pela plataforma. */
export async function isApprovedDoctor(admin: any, userId: string): Promise<boolean> {
  const { data, error } = await admin.from("doctors").select("crm, approval_status, is_approved_by_admin")
    .eq("user_id", userId).limit(1).maybeSingle();
  if (error || !data) return false;
  return Boolean(String(data.crm ?? "").trim()) && (data.approval_status === "approved" || data.is_approved_by_admin === true);
}

export async function loadProtocolsOnly(admin: any, clinicId: string): Promise<string> {
  const { data, error } = await admin.from("clinic_protocols").select("title, category, content")
    .eq("clinic_id", clinicId).eq("category", "protocolo_clinico").order("updated_at", { ascending: false }).limit(20);
  if (error || !(data ?? []).length) return "";
  let budget = 10_000;
  const out: string[] = [];
  for (const p of data as Array<{ title: string; content: string }>) {
    const t = `### ${p.title}\n${p.content}`;
    if (t.length > budget) break;
    out.push(t);
    budget -= t.length;
  }
  return `PROTOCOLOS CLÍNICOS DA UNIDADE:\n${out.join("\n\n")}`;
}

/** Resumo pré-consulta: o agendamento (pelo código) e as visitas anteriores do mesmo paciente nesta clínica. */
export async function loadPreConsultContext(admin: any, clinicId: string, code: string): Promise<string> {
  const clean = code.trim().toUpperCase();
  if (!/^[A-Z0-9-]{4,20}$/.test(clean)) return "AGENDAMENTO: código não informado ou inválido. Peça o código ao médico.";
  const { data: b, error } = await admin.from("clinic_bookings")
    .select("id, patient_id, service_name, kind, scheduled_at, status, attendance")
    .eq("clinic_id", clinicId).eq("code", clean).maybeSingle();
  if (error || !b) return "AGENDAMENTO: não encontrado nesta clínica.";
  const { data: prev } = await admin.from("clinic_bookings")
    .select("service_name, kind, scheduled_at, status, attendance")
    .eq("clinic_id", clinicId).eq("patient_id", b.patient_id).neq("id", b.id)
    .lt("scheduled_at", b.scheduled_at).order("scheduled_at", { ascending: false }).limit(10);
  const label = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const history = (prev ?? []).map((p: any) => `- ${label(p.scheduled_at)}: ${p.kind} · ${p.service_name} · ${p.status}${p.attendance === "no_show" ? " · faltou" : ""}`);
  return [
    `AGENDAMENTO ${clean}: ${b.kind} · ${b.service_name} · ${label(b.scheduled_at)} · ${b.status}.`,
    history.length ? `VISITAS ANTERIORES NESTA CLÍNICA:\n${history.join("\n")}` : "VISITAS ANTERIORES NESTA CLÍNICA: nenhuma registrada.",
    "A plataforma não tem triagem nem prontuário deste paciente na rede presencial: deixe claro o que precisa ser perguntado na consulta.",
  ].join("\n");
}

export async function handleClinicManagerRequest(
  req: Request,
  body: ClinicManagerRequest,
  apiKey: string,
): Promise<{ status: number; payload: Record<string, unknown> }> {
  const authHeader = req.headers.get("Authorization") || "";
  if (!authHeader.startsWith("Bearer ")) {
    return { status: 401, payload: { ok: false, error: "Entre na sua conta para usar a assistente da clínica." } };
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
  if (!supabaseUrl || !serviceKey || !anonKey) {
    return { status: 500, payload: { ok: false, error: "Configuração do servidor incompleta." } };
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData?.user) {
    return { status: 401, payload: { ok: false, error: "Sessão expirada. Entre novamente." } };
  }
  const userId = userData.user.id;

  const clinicId = String(body.clinicId || "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(clinicId)) {
    return { status: 400, payload: { ok: false, error: "Clínica inválida." } };
  }

  const admin = createClient(supabaseUrl, serviceKey);
  const [memberRes, adminRes, clinicRes] = await Promise.all([
    admin.from("clinic_members").select("clinic_id").eq("clinic_id", clinicId).eq("user_id", userId).maybeSingle(),
    admin.from("user_roles").select("role").eq("user_id", userId).eq("role", "admin").maybeSingle(),
    admin.from("partner_clinics").select("slug, name, city, state, opening_hours, services, page").eq("id", clinicId).maybeSingle(),
  ]);

  if (!memberRes.data && !adminRes.data) {
    return { status: 403, payload: { ok: false, error: "Sem permissão para esta clínica." } };
  }

  const clinicalTask = isClinicalTask(body.task);
  if (clinicalTask && !(await isApprovedDoctor(admin, userId))) {
    return { status: 403, payload: { ok: false, error: "O apoio clínico é exclusivo para médicos com CRM aprovado na plataforma." } };
  }

  if (!apiKey) {
    return { status: 503, payload: { ok: false, error: "Chave Gemini não configurada." } };
  }

  const message = String(body.message || "").trim().slice(0, 12000)
    || (body.task === "resumo_pre_consulta" ? "Monte o resumo pré-consulta deste agendamento." : "");
  if (!message && !body.attachment?.base64) {
    return { status: 400, payload: { ok: false, error: "Escreva uma mensagem ou anexe o laudo para revisão." } };
  }

  const clinic = clinicRes.data as { slug?: string; name?: string; city?: string; state?: string; opening_hours?: string; services?: Array<{ name?: string; price?: number }>; page?: { agent_name?: string } | null } | null;
  const rawAgent = String(clinic?.page?.agent_name ?? "").replace(/^enf[ªa.]?\s*/i, "").trim();
  const agentShort = rawAgent && !/^assistente$/i.test(rawAgent)
    ? rawAgent
    : clinic?.slug === "1cor-umcor-barueri-alphaville" ? "Clara" : "Brisa";
  const agentTitle = `Enfª ${agentShort}`;
  const basePrompt = clinicalTask ? CLINICAL_SUPPORT_PROMPT : SYSTEM_PROMPT;
  const effectiveSystemPrompt = agentTitle !== "Enfª Brisa" ? basePrompt.replaceAll("Enfª Brisa", agentTitle) : basePrompt;
  const servicesList = Array.isArray(clinic?.services)
    ? clinic!.services.map((s) => `${s.name}${typeof s.price === "number" ? ` (R$ ${s.price})` : ""}`).join(", ")
    : "";

  const operational = body.task === "revisar_laudo"
    ? ""
    : body.task === "resumo_pre_consulta"
      ? await loadPreConsultContext(admin, clinicId, String(body.bookingCode || ""))
      : clinicalTask
        ? await loadProtocolsOnly(admin, clinicId)
        : await loadClinicOperationalContext(admin, clinicId);

  const clinicContext = [
    `Clínica atual: ${clinic?.name || body.clinicName || "Clínica Parceira"} (${clinic?.city || ""}/${clinic?.state || ""}).`,
    clinic?.opening_hours ? `Horários: ${clinic.opening_hours}.` : "",
    servicesList ? `Serviços ativos: ${servicesList}.` : "",
    operational,
    clinicalTask
      ? clinicalTaskLine(body.task as ClinicalTask, body.documentType)
      : body.task === "revisar_laudo"
      ? `TAREFA ATUAL: Revisão e correção de laudo de cardiologia${body.examType ? ` (${body.examType})` : ""}.`
      : "TAREFA ATUAL: Consultoria de gestão clínica, atendimento e apoio cardiológico.",
  ].filter(Boolean).join("\n");

  const contents: Array<{ role: "user" | "model"; parts: Array<Record<string, unknown>> }> = [];
  for (const h of (body.history ?? []).slice(-10)) {
    const txt = String(h?.content || "").trim().slice(0, 4000);
    if (!txt) continue;
    contents.push({ role: h.role === "assistant" ? "model" : "user", parts: [{ text: txt }] });
  }

  const userParts: Array<Record<string, unknown>> = [];
  if (message) userParts.push({ text: message });
  if (body.attachment?.base64 && body.attachment?.mimeType) {
    const allowedMime = /^(application\/pdf|image\/(jpeg|png|webp))$/i;
    if (!allowedMime.test(body.attachment.mimeType)) {
      return { status: 400, payload: { ok: false, error: "Envie o laudo em PDF, JPG, PNG ou WEBP (ou cole o texto)." } };
    }
    if (body.attachment.base64.length > 8_000_000) {
      return { status: 400, payload: { ok: false, error: "Arquivo acima do limite de 6 MB." } };
    }
    userParts.push({
      inlineData: {
        mimeType: body.attachment.mimeType,
        data: body.attachment.base64,
      },
    });
  }
  contents.push({ role: "user", parts: userParts });

  let lastErr = "";
  for (const model of MANAGER_MODELS) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          signal: AbortSignal.timeout(45_000),
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: `${effectiveSystemPrompt}\n\nCONTEXTO DA CLÍNICA:\n${clinicContext}` }] },
            contents,
            generationConfig: {
              temperature: body.task === "revisar_laudo" || clinicalTask ? 0.2 : 0.45,
              maxOutputTokens: 2048,
            },
          }),
        },
      );
      if (!res.ok) {
        lastErr = `${model}:${res.status}`;
        continue;
      }
      const json = await res.json();
      const reply = (json?.candidates?.[0]?.content?.parts ?? [])
        .map((p: { text?: string }) => p.text || "")
        .join("")
        .trim();
      if (reply) {
        return { status: 200, payload: { ok: true, reply: clinicalTask ? withClinicalDisclaimer(reply) : reply, model } };
      }
      lastErr = `${model}:empty`;
    } catch (e) {
      lastErr = `${model}:${e instanceof Error ? e.name : "err"}`;
    }
  }

  return {
    status: 502,
    payload: { ok: false, error: `A ${agentTitle} não conseguiu responder agora (${lastErr}). Tente novamente em instantes.` },
  };
}
