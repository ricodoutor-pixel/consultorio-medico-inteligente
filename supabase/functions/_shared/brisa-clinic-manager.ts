import { createClient } from "npm:@supabase/supabase-js@2";

const MANAGER_MODELS = ["gemini-2.5-pro", "gemini-2.5-flash"];

export interface ClinicManagerRequest {
  clinicId: string;
  clinicName?: string;
  task?: "chat" | "revisar_laudo";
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

  if (!apiKey) {
    return { status: 503, payload: { ok: false, error: "Chave Gemini não configurada." } };
  }

  const message = String(body.message || "").trim().slice(0, 12000);
  if (!message && !body.attachment?.base64) {
    return { status: 400, payload: { ok: false, error: "Escreva uma mensagem ou anexe o laudo para revisão." } };
  }

  const clinic = clinicRes.data as { slug?: string; name?: string; city?: string; state?: string; opening_hours?: string; services?: Array<{ name?: string; price?: number }>; page?: { agent_name?: string } | null } | null;
  const rawAgent = String(clinic?.page?.agent_name ?? "").replace(/^enf[ªa.]?\s*/i, "").trim();
  const agentShort = rawAgent && !/^assistente$/i.test(rawAgent)
    ? rawAgent
    : clinic?.slug === "1cor-umcor-barueri-alphaville" ? "Clara" : "Brisa";
  const agentTitle = `Enfª ${agentShort}`;
  const effectiveSystemPrompt = agentTitle !== "Enfª Brisa" ? SYSTEM_PROMPT.replaceAll("Enfª Brisa", agentTitle) : SYSTEM_PROMPT;
  const servicesList = Array.isArray(clinic?.services)
    ? clinic!.services.map((s) => `${s.name}${typeof s.price === "number" ? ` (R$ ${s.price})` : ""}`).join(", ")
    : "";

  const operational = body.task === "revisar_laudo" ? "" : await loadClinicOperationalContext(admin, clinicId);

  const clinicContext = [
    `Clínica atual: ${clinic?.name || body.clinicName || "Clínica Parceira"} (${clinic?.city || ""}/${clinic?.state || ""}).`,
    clinic?.opening_hours ? `Horários: ${clinic.opening_hours}.` : "",
    servicesList ? `Serviços ativos: ${servicesList}.` : "",
    operational,
    body.task === "revisar_laudo"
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
              temperature: body.task === "revisar_laudo" ? 0.2 : 0.45,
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
        return { status: 200, payload: { ok: true, reply, model } };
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
