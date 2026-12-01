import { requireUserAuth } from "../_shared/user-auth.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { rateLimit, clientIp } from "../_shared/ai-guard.ts";
import { getCorsHeaders } from "../_shared/cors.ts";

const GEMINI_API_KEY = Deno.env.get('GEMINI_API_KEY') || Deno.env.get('GOOGLE_GENERATIVE_AI_API_KEY') || '';
// Gateway do Lovable desligado (independência, 01/12/2026): IA só pelo Gemini direto (GEMINI_API_KEY).
const LOVABLE_API_KEY = '';

// SECURITY: Sanitize all user-supplied fields before interpolating into system prompt
// Prevents prompt injection attacks that could override CFM/ANVISA directives
const sanitizePromptInput = (val?: string, max = 80) =>
  (val || "").replace(/[\x00-\x1F`"'\\]/g, "").replace(/<[^>]*>?/gm, "").trim().slice(0, max);

serve(async (req: Request) => {
  const cors = getCorsHeaders(req);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const authDenied = await requireUserAuth(req, cors);
  if (authDenied) return authDenied;

  // 🔐 Rate limit por IP (endpoint público — protege a chave de IA)
  const limited = await rateLimit({
    bucket: 'brisa_web_chat',
    key: clientIp(req),
    maxHits: 20,
    windowSeconds: 60,
    cors,
    message: 'Muitas mensagens em pouco tempo. Aguarde 1 minuto e tente novamente. 🌿',
  });
  if (limited) return limited;
  const dailyLimited = await rateLimit({
    bucket: 'brisa_web_chat_day', key: clientIp(req), maxHits: 150, windowSeconds: 86400, cors,
    message: 'Limite diário do chat atingido. Fale com a Brisa no WhatsApp +55 11 99136-3154. 🌿',
  });
  if (dailyLimited) return dailyLimited;

  try {
    const { messages, leadInfo } = await req.json();

    // Only name-shaped, digit-only and short word values may reach the instructions.
    const nameOnly = (v: unknown, words = 4, max = 40) => String(v ?? "").normalize("NFC").replace(/[^\p{L}\s]/gu, " ").replace(/\s+/g, " ").trim().split(" ").slice(0, words).join(" ").slice(0, max);
    const safeName = nameOnly(sanitizePromptInput(leadInfo?.name, 80));
    const safePhone = String(leadInfo?.phone ?? "").replace(/\D/g, "").slice(0, 15);
    const safeCategory = nameOnly(sanitizePromptInput(leadInfo?.category, 50), 3, 30);
    const safeAudience = sanitizePromptInput(leadInfo?.audience, 40).toLowerCase();
    const isDoctor = safeAudience.includes("medic") || safeAudience.includes("doutor") || safeAudience.includes("prescritor");

    const systemPrompt = `Você é a Enfª Brisa 🌿, assistente interna oficial da plataforma Planta y Raiz (atendimento DENTRO da plataforma, canal web).
Aja de forma empática, profissional, elegante e objetiva. Português do Brasil.

Contexto do usuário atual:
- Nome: ${safeName || "Não informado"}
- Contato: ${safePhone || "Não informado"}
- Perfil: ${isDoctor ? 'MÉDICO PRESCRITOR' : 'PACIENTE'}
- Categoria de Suporte: ${safeCategory || "Geral"}

${isDoctor ? `ORIENTAÇÃO A MÉDICOS:
- Explique o Consultório Virtual: chave de plantão ON/OFF (reflete em tempo real no card em Profissionais/Telemedicina), agenda, prontuário e assinatura digital de receitas.
- Oriente sobre videochamada (Jitsi) e chat com o paciente, repasses/split, saques via Pix e planos profissionais.
- Nunca discuta conduta clínica de um paciente específico sem que o médico acesse o prontuário.` : `ORIENTAÇÃO A PACIENTES:
- Acolha, faça triagem breve dos sintomas e explique as modalidades: Orientação Técnica R$ 30, Consulta por Chat R$ 100, Consulta por Vídeo R$ 150, Retorno R$ 90. Não existe consulta de emergência paga: em sinais de alarme, oriente o SAMU (192) ou o pronto-socorro.
- Todos os pagamentos da plataforma são processados pelo Mercado Pago (PIX, cartão ou boleto).
- Médicos disponíveis: consulte a vitrine em https://plantayraiz.com.br/profissionais. A Orientação Técnica (educativa, primeiro passo) é feita pela Enfª Brisa (assistente virtual, com supervisão técnica da Dra. Suelen Naves Rodrigues, CRM 49354/PR).
- Em sinais de emergência real, oriente procurar pronto-socorro imediatamente.`}

COMPLIANCE OBRIGATÓRIO:
- A Planta y Raiz (Bezerra Med Soluções Integradas Ltda, CNPJ 30.740.319/0001-14) é apenas plataforma de intermediação tecnológica; não é clínica, não vende medicamentos e não presta atos médicos.
- Você NÃO dá diagnósticos, NÃO prescreve e NÃO indica doses. Encaminhe sempre ao profissional habilitado.
- Supervisão técnica: Dra. Suelen Naves Rodrigues (CRM 49354/PR).`;

    let reply = "";

    // 1. Tentar Lovable AI Gateway com google/gemini-3.8-flash (Cérebro Primário)
    if (LOVABLE_API_KEY) {
      try {
        const gwMessages = [
          { role: "system", content: systemPrompt },
          ...(messages ?? []).map((m: any) => ({
            role: m.role === "assistant" ? "assistant" : "user",
            content: String(m.content ?? ""),
          })),
        ];

        const gwRes = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${LOVABLE_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "google/gemini-3.8-flash",
            messages: gwMessages,
            temperature: 0.7,
            max_tokens: 500,
          }),
        });

        if (gwRes.ok) {
          const gwData = await gwRes.json();
          reply = gwData?.choices?.[0]?.message?.content?.trim() || "";
        }
      } catch (err: any) {
        console.warn("[brisa-web-chat] Erro no gateway Lovable:", err?.message);
      }
    }

    // 2. Tentar Google AI Studio direto com gemini-2.5-flash (Fallback)
    if (!reply && GEMINI_API_KEY) {
      try {
        const geminiMessages = (messages ?? []).map((m: any) => ({
          role: m.role === "assistant" ? "model" : "user",
          parts: [{ text: String(m.content ?? "") }],
        }));

        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${GEMINI_API_KEY}`;
        const response = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: geminiMessages,
            generationConfig: {
              maxOutputTokens: 450,
              temperature: 0.7,
            },
          }),
        });

        if (response.ok) {
          const data = await response.json();
          reply = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";
        }
      } catch (err: any) {
        console.warn("[brisa-web-chat] Erro no Google direto:", err?.message);
      }
    }

    // 3. Repertório Clínico Determinado (caso ambos os gateways estejam inacessíveis)
    if (!reply) {
      const lastUserMsg = String((messages ?? []).slice(-1)[0]?.content || "").toLowerCase();
      if (/cadastro|cadastrar|conta|login/i.test(lastUserMsg)) {
        reply = "O cadastro na Planta y Raiz é 100% gratuito e leva menos de 1 minuto! Você pode criar sua conta em plantayraiz.com.br/cadastro para acessar seus exames e consultas.";
      } else if (/consulta|m[eé]dico|valor|pre[çc]o|agend/i.test(lastUserMsg)) {
        reply = "Para consultar com nossos médicos especialistas, temos atendimento por chat por R$ 100 ou por vídeo ao vivo por R$ 150. Acesse plantayraiz.com.br/agendamento para escolher o profissional de sua preferência!";
      } else if (/orienta[çc][ãa]o/i.test(lastUserMsg)) {
        reply = "A Orientação Técnica custa R$ 30 e é o início do cuidado, com triagem e educação em saúde conduzida pela Enfª Brisa em plantayraiz.com.br/orientacao-tecnica.";
      } else {
        reply = "Olá! Sou a Enfª Brisa da Planta y Raiz. Posso te orientar sobre o cadastro gratuito, nossos 11 exames de triagem pelo celular, a Orientação Técnica a R$ 30 ou o agendamento de consultas médicas. Como posso te ajudar hoje?";
      }
    }

    return new Response(JSON.stringify({ text: reply }), { headers: { ...cors, "Content-Type": "application/json" } });

  } catch (error: any) {
    console.error("Erro na função brisa-web-chat:", error);
    return new Response(JSON.stringify({ 
      text: "Olá! Sou a Enfª Brisa da Planta y Raiz. Estou à disposição para orientar sobre exames, cadastro ou agendamento de teleconsultas. Como posso te acolher hoje?" 
    }), { headers: { ...cors, "Content-Type": "application/json" } });
  }
});
