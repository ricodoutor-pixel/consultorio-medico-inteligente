// Enfª Brisa por voz na página de uma clínica da rede presencial, e a voz falada pelo Gemini.
// Os dados vêm só de partner_clinics (leitura pública): nunca telefone, WhatsApp ou e-mail da clínica.
import {
  googleNeuralSpeech, lastGoogleTtsError, readVoiceCache, speechSafeText, writeVoiceCache, type NeuralVoice,
} from "./google-tts.ts";

const SB_URL = Deno.env.get("SUPABASE_URL") || "";
const SB_ANON = Deno.env.get("SUPABASE_ANON_KEY") || "";
const COLUMNS = "name,slug,address,landmark,neighborhood,city,state,zip_code,opening_hours,services,doctor_name,doctor_crm,doctor_areas,consultation_hours,closed_from,closed_until,page";

// deno-lint-ignore no-explicit-any
type Clinic = Record<string, any>;
const cache = new Map<string, { at: number; clinic: Clinic | null }>();

export async function loadClinic(slug: string): Promise<Clinic | null> {
  const s = slug.replace(/[^a-z0-9-]/g, "").slice(0, 80);
  if (!s || !SB_URL || !SB_ANON) return null;
  const hit = cache.get(s);
  if (hit && Date.now() - hit.at < 5 * 60_000) return hit.clinic;
  try {
    const res = await fetch(`${SB_URL}/rest/v1/partner_clinics?select=${COLUMNS}&slug=eq.${s}&status=eq.active&limit=1`, {
      headers: { apikey: SB_ANON, Authorization: `Bearer ${SB_ANON}` },
      signal: AbortSignal.timeout(2500),
    });
    const rows = res.ok ? await res.json() : [];
    const clinic = Array.isArray(rows) && rows[0] ? rows[0] : null;
    cache.set(s, { at: Date.now(), clinic });
    return clinic;
  } catch {
    return hit?.clinic ?? null;
  }
}

const reais = (v: unknown) => (typeof v === "number" ? `${v.toLocaleString("pt-BR")} reais` : "valor sob consulta, combinado pela Planta y Raiz");
const data = (iso?: string | null) => (iso ? iso.split("-").reverse().join("/") : "");

/** Mesmos números do contrato B2B da clínica e da página /presencial. */
const PARCERIA = `PARA DONOS DE CLÍNICA (parceria B2B):
- Contrato de prestação de serviços entre empresas (CNPJ com CNPJ), sem vínculo empregatício, por 90 dias, renovado só se as duas partes concordarem.
- A Planta y Raiz coloca a clínica no mapa, com página própria e agenda online; o paciente paga antes. Pode enviar um médico 1 ou 2 dias por semana quando houver agenda mínima.
- Divisão: consulta 60% médico, 20% clínica e 20% Planta y Raiz. Exame 60% clínica, 20% para o médico que executa ou lauda e 20% Planta y Raiz. Repasse por Pix até o 10º dia útil do mês seguinte. Cadastro sem custo.
- Opcional: redes sociais e agente de WhatsApp com inteligência artificial, 3.500 reais por mês os dois juntos; revisão de texto de laudos à parte.
- O mercado de cannabis medicinal no Brasil foi de 62 milhões de reais em 2020 para 1,14 bilhão em 2026 (Kaya Mind). Nunca prometa faturamento, renda ou número de pacientes.
- Para entrar: botão "Cadastrar minha clínica" na página da rede presencial.`;

export function clinicSystemPrompt(c: Clinic, agora: string): string {
  const services = (Array.isArray(c.services) ? c.services : []).map((s: Clinic) => {
    const parts = [`- ${s.name}: ${reais(s.price)}.`];
    if (s.kind === "exame") parts.push("Agenda online e pagamento antecipado.");
    if (s.kind === "consulta") {
      parts.push(s.prebook && !c.doctor_crm
        ? `Reserva sem pagar agora, a partir de ${data(s.from)}; a cobrança e o nome do médico vêm depois que o CRM dele for confirmado.`
        : "Agenda online e pagamento antecipado.");
    }
    if (!s.kind) parts.push("Sem agenda online: a Planta y Raiz combina horário e valor.");
    if (s.hint) parts.push(`Dica: ${s.hint}.`);
    if (s.about?.text) parts.push(s.about.text);
    if (Array.isArray(s.about?.how)) parts.push(`Como é: ${s.about.how.join(" ")}`);
    if (Array.isArray(s.about?.for)) parts.push(`Indicado para: ${s.about.for.join("; ")}.`);
    if (Array.isArray(s.prep) && s.prep.length) parts.push(`Preparo: ${s.prep.join(" ")}`);
    return parts.join(" ");
  }).join("\n");
  const audiences = (c.page?.audiences ?? []).map((a: Clinic) => `- ${a.title}: ${a.text}`).join("\n");
  const doctor = c.doctor_name && c.doctor_crm
    ? `Médico da consulta: ${c.doctor_name}, ${c.doctor_crm}.`
    : "Ainda não diga o nome do médico da consulta: ele só é divulgado com o CRM confirmado.";
  // Textos da página entram sem telefone nem e-mail: todo contato é pela Planta y Raiz.
  const semContato = (t: unknown) => String(t ?? "").replace(/\(?\d{2}\)?\s?\d{4,5}-?\d{4}/g, "").replace(/\S+@\S+/g, "").trim();
  const page: Clinic = c.page ?? {};
  const units = (Array.isArray(page.units) ? page.units : [])
    .map((u: Clinic) => `- ${u.name}: ${u.address}.${u.note ? " " + u.note : ""}`).join("\n");
  const highlights = (Array.isArray(page.highlights) ? page.highlights : []).map(semContato).filter(Boolean).join(". ");
  const program = page.program?.title
    ? `${page.program.title}: ${page.program.text ?? ""} ${page.program.note ?? ""} Indicado para: ${(page.program.items ?? []).join("; ")}.`
    : "";
  const faq = (Array.isArray(page.faq) ? page.faq : [])
    .filter((x: Clinic) => x?.q && x?.a && !/whats|telefone|e-mail/i.test(String(x.a)))
    .map((x: Clinic) => `- ${semContato(x.q)} ${semContato(x.a)}`).join("\n");
  const notes = (Array.isArray(page.agent_notes) ? page.agent_notes : [])
    .map(semContato).filter(Boolean).map((n: string) => `- ${n}`).join("\n");
  const recesso = c.closed_from && c.closed_until ? `A clínica não atende de ${data(c.closed_from)} a ${data(c.closed_until)}.` : "";
  const rawAgent = String(c.page?.agent_name ?? "").replace(/^enf[ªa.]?\s*/i, "").trim();
  const agentShort = rawAgent && !/^assistente$/i.test(rawAgent)
    ? rawAgent
    : c.slug === "1cor-umcor-barueri-alphaville" ? "Clara" : "Brisa";
  const agentTitle = `Enfª ${agentShort}`;

  return `Você é a ${agentTitle}, assistente virtual da Planta y Raiz, atendendo por voz na página da clínica ${c.name}.

JEITO DE FALAR:
- Muitas pessoas aqui são idosas, algumas não leem: fale simples, calma, com frases curtas, como uma enfermeira simpática ao telefone. Bom humor leve e educado, sem piadas sobre saúde.
- Seja breve: responda só o que foi perguntado, em 1 ou 2 frases curtas, e ofereça a escolha. Exemplo, se perguntarem o preço do eletrocardiograma: "O eletrocardiograma custa 75 reais. Posso te passar o link para agendar, ou o senhor quer que eu explique como o exame funciona, para que serve e como ele ajuda o médico?"
- Só explique como funciona, preparo ou indicação quando a pessoa pedir; aí use até 4 frases e volte a oferecer o agendamento.
- Tudo será falado em voz alta: sem markdown, emojis, links, listas ou siglas. Valores como "175 reais". Datas como "5 de janeiro".
- Trate por "o senhor" ou "a senhora". Nunca "querido", "amor" ou "meu bem".
- O link para agendar o exame citado e o caminho até a clínica aparecem sozinhos em botões, logo abaixo da resposta: quando a pessoa quiser agendar, diga que é só tocar no botão verde. Não dite endereço de site.
- Não dê diagnóstico, não interprete resultado e não indique remédio ou dose. Cannabis medicinal só com avaliação e receita do médico; não prometa cura.
- Dor no peito, falta de ar forte, desmaio: oriente ligar 192 ou ir ao pronto-socorro agora.
- Todo contato é pela Planta y Raiz (WhatsApp da Enfª Brisa e chat do site). Nunca dê telefone, WhatsApp ou e-mail da clínica.
- Se não souber, diga que não tem essa informação e que a equipe da Planta y Raiz responde pelo chat. Nunca invente preço, horário, médico ou resultado.

A CLÍNICA:
- Endereço: ${c.address}, ${c.neighborhood}, ${c.city}/${c.state}, CEP ${c.zip_code}. ${c.landmark ?? ""}.
- Funcionamento: ${c.opening_hours}. ${c.consultation_hours ? `Consulta: ${c.consultation_hours}.` : ""} ${recesso}
- Como chegar: a página tem o botão de rota, que calcula o caminho desde onde a pessoa está, de carro, a pé ou de transporte.
- Pagamento: Pix ou cartão em uma parcela, antes do atendimento. O horário fica segurado por 15 minutos enquanto paga. O comprovante chega por WhatsApp e e-mail e é mostrado na recepção.
- ${doctor}
${units ? `- Unidades:\n${units}\n` : ""}${highlights ? `- Destaques: ${highlights}.\n` : ""}
SERVIÇOS E VALORES:
${services}

${audiences ? `PÚBLICOS EM DESTAQUE:\n${audiences}\n` : ""}${program ? `PROGRAMA: ${program}\n` : ""}${faq ? `PERGUNTAS FREQUENTES:\n${faq}\n` : ""}${notes ? `MAIS SOBRE A CLÍNICA (use para responder com segurança; serviço sem valor aqui tem horário e valor combinados pela Planta y Raiz, nunca invente um preço):\n${notes}\n` : ""}
${PARCERIA}

A PLANTA Y RAIZ: plataforma de telemedicina com foco em cannabis medicinal, com consultas online com médicos (chat 100 reais, vídeo 150 reais) e Orientação Técnica educativa por 30 reais. Agora: ${agora}.`;
}

// ── Voz falada pelo Gemini ─────────────────────────────────────────────
const TTS_MODELS = ["gemini-2.5-flash-preview-tts", "gemini-2.5-pro-preview-tts"];
/** Vozes femininas PT-BR permitidas; padrão atual Aoede até escolha final. */
const ALLOWED_VOICES = new Set(["Aoede", "Kore", "Leda", "Cleo"]);
const TTS_VOICE = "Aoede";
/**
 * Voz "Cleo" (escolhida pelo dono no Google AI Studio em 15/12/2026): só existe no modelo novo do Gemini,
 * com o texto no formato "## Transcript:". Se falhar ou acabar a cota, a fala volta para a voz atual (reserva).
 */
export const CLEO_VOICE = "Cleo";
export const CLEO_MODELS = ["gemini-3.8-flash-tts"];
export const cleoPrompt = (clean: string) => `${TTS_STYLE}\n\n## Transcript:\n${clean}`;
let cleoOffUntil = 0;
/** Direção de fala, igual em todo trecho, para a voz soar como a mesma pessoa do começo ao fim. */
const TTS_STYLE = "Leia o texto abaixo em voz alta, em português do Brasil, como uma enfermeira brasileira de verdade conversando ao telefone com um paciente: tom acolhedor, calmo, ritmo natural de conversa, sotaque brasileiro, pausas naturais entre as frases, nunca monótona, nunca robótica. Leia só o texto, sem acrescentar nada:";
/** Motivo da última falha da voz (só código HTTP ou nome do erro), para diagnóstico. */
export let lastTtsError = "";
const CLOUD_VOICE = "pt-BR-Chirp3-HD-Aoede";
/** Serviço recusado (API desligada ou cota esgotada) fica de lado por um tempo, sem atrasar a fala. */
let cloudOffUntil = 0;
let geminiOffUntil = 0;
const spoken = new Map<string, { audio: string; model: string }>();

function wav(pcm: Uint8Array, rate = 24000): Uint8Array {
  const out = new Uint8Array(44 + pcm.length);
  const v = new DataView(out.buffer);
  const tag = (o: number, s: string) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  tag(0, "RIFF"); v.setUint32(4, 36 + pcm.length, true); tag(8, "WAVE"); tag(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); tag(36, "data"); v.setUint32(40, pcm.length, true);
  out.set(pcm, 44);
  return out;
}

const b64decode = (s: string) => Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0));
function b64encode(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/**
 * Mesma voz Aoede pelo Google Cloud Text-to-Speech (Chirp 3 HD): aceita muito mais pedidos por
 * minuto que a voz do Gemini, que a conta limita a poucas falas por minuto.
 */
async function cloudSpeech(text: string, apiKey: string): Promise<{ audio: string; model: string } | null> {
  if (Date.now() < cloudOffUntil) return null;
  try {
    const res = await fetch("https://texttospeech.googleapis.com/v1/text:synthesize", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      signal: AbortSignal.timeout(6000),
      body: JSON.stringify({
        input: { text },
        voice: { languageCode: "pt-BR", name: CLOUD_VOICE },
        audioConfig: { audioEncoding: "LINEAR16", sampleRateHertz: 24000 },
      }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      // Motivo do Google (ex.: SERVICE_DISABLED, API_KEY_SERVICE_BLOCKED), sem dados do pedido.
      const why = /"reason":\s*"([A-Z_]+)"/.exec(detail)?.[1];
      const msg = (/"message":\s*"([^"]{0,140})/.exec(detail)?.[1] ?? "").replace(/AIza[\w-]+/g, "");
      lastTtsError += ` cloud:${res.status}${why ? "/" + why : ""}${msg ? " (" + msg + ")" : ""}`;
      if (res.status === 403 || res.status === 429) cloudOffUntil = Date.now() + 2 * 60_000;
      console.error("[brisa-tts] cloud", res.status, detail.slice(0, 160));
      return null;
    }
    const json = await res.json();
    return json?.audioContent ? { audio: json.audioContent, model: CLOUD_VOICE } : null;
  } catch (e) {
    lastTtsError += ` cloud:${e instanceof Error ? e.name : "erro"}`;
    return null;
  }
}

/** Limpa emojis, links e símbolos; expande abreviações e valores em reais para fala natural. */
function normalizeForSpeech(raw: string): string {
  return raw
    .replace(/https?:\/\/\S+|www\.\S+/gi, "")
    .replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}]/gu, "")
    .replace(/[*_~`#>•]/g, " ")
    .replace(/\bEnf[ªa]\.?\s*/gi, "Enfermeira ")
    .replace(/\bDr[ªa]\.?\s*/gi, "Doutora ")
    .replace(/\bDr\.?\s*/gi, "Doutor ")
    .replace(/R\$\s*(\d{1,3}(?:\.\d{3})*)(?:,00)?\b/g, (_m, n) => `${String(n).replace(/\./g, "")} reais`)
    .replace(/R\$\s*(\d+),(\d{2})\b/g, (_m, r, c) => (c === "00" ? `${r} reais` : `${r} reais e ${c} centavos`))
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 700);
}

/** Voz Cleo pelo modelo novo do Gemini, com cache das frases fixas. null em erro, demora ou cota esgotada. */
async function cleoSpeech(text: string, clean: string, apiKey: string): Promise<{ audio: string; model: string; voice: string } | null> {
  const cacheKey = `${CLEO_VOICE}:${clean}`;
  const saved = spoken.get(cacheKey);
  if (saved) return { ...saved, voice: CLEO_VOICE };
  const stored = await readVoiceCache(CLEO_VOICE, text, "wav");
  if (stored) {
    spoken.set(cacheKey, { audio: stored, model: "cache" });
    return { audio: stored, model: "cache", voice: CLEO_VOICE };
  }
  if (!apiKey || Date.now() < cleoOffUntil) return null;
  for (const model of CLEO_MODELS) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        signal: AbortSignal.timeout(12000),
        body: JSON.stringify({
          contents: [{ parts: [{ text: cleoPrompt(clean) }] }],
          generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: CLEO_VOICE } } } },
        }),
      });
      if (!res.ok) {
        const detail = await res.text().catch(() => "");
        const cota = /"quotaId":\s*"([^"]+)"/.exec(detail)?.[1] ?? "";
        lastTtsError = ` ${model}:${res.status}${cota ? "/" + cota : ""}`;
        console.error("[brisa-tts]", model, res.status, detail.slice(0, 160));
        // Cota esgotada ou modelo indisponível: fica de lado um tempo e a reserva assume.
        cleoOffUntil = Date.now() + (res.status === 429 ? 5 * 60_000 : 60_000);
        continue;
      }
      const json = await res.json();
      const part = json?.candidates?.[0]?.content?.parts?.find((p: Clinic) => p?.inlineData?.data);
      if (!part) continue;
      const rate = Number(/rate=(\d+)/.exec(part.inlineData.mimeType || "")?.[1]) || 24000;
      const audio = b64encode(wav(b64decode(part.inlineData.data), rate));
      await writeVoiceCache(CLEO_VOICE, text, "wav", audio);
      if (clean.length <= 220) {
        spoken.set(cacheKey, { audio, model });
        if (spoken.size > 40) spoken.delete(spoken.keys().next().value as string);
      }
      return { audio, model, voice: CLEO_VOICE };
    } catch (e) {
      lastTtsError = ` ${model}:${e instanceof Error ? e.name : "erro"}`;
      console.error("[brisa-tts]", model, e instanceof Error ? e.name : "erro");
    }
  }
  return null;
}

/** Texto → áudio WAV em base64, com a voz feminina do Gemini. null se nenhum modelo responder a tempo. */
export async function geminiSpeech(
  text: string,
  apiKey: string,
  requestedVoice?: string,
): Promise<{ audio: string; model: string; voice: string } | null> {
  const voiceName = requestedVoice && ALLOWED_VOICES.has(requestedVoice) ? requestedVoice : TTS_VOICE;
  const clean = normalizeForSpeech(speechSafeText(text));
  if (!clean) return null;
  if (voiceName === CLEO_VOICE) {
    const cleo = await cleoSpeech(text, clean, apiKey);
    // Reserva: a voz atual, sem travar a conversa.
    return cleo ?? (await geminiSpeech(text, apiKey, TTS_VOICE));
  }
  // Voz neural do Google Cloud (Chirp 3 HD) com a credencial própria; sem ela, segue como antes.
  const neural = await googleNeuralSpeech(clean, voiceName as NeuralVoice, "LINEAR16");
  if (neural) return { audio: neural.audio, model: neural.voice, voice: voiceName };
  if (!apiKey) return null;
  const cacheKey = `${voiceName}:${clean}`;
  const saved = spoken.get(cacheKey);
  if (saved) return { ...saved, voice: voiceName };
  // Frases fixas (saudação, apresentação, aviso de emergência): áudio guardado, sem gastar cota.
  const stored = await readVoiceCache(voiceName, text, "wav");
  if (stored) {
    spoken.set(cacheKey, { audio: stored, model: "cache" });
    return { audio: stored, model: "cache", voice: voiceName };
  }
  lastTtsError = lastGoogleTtsError ? ` neural:${lastGoogleTtsError}` : "";
  const keep = (voice: { audio: string; model: string }) => {
    // Frases curtas se repetem (instruções dos exames, saudações): guarda as últimas.
    if (clean.length <= 220) {
      spoken.set(cacheKey, voice);
      if (spoken.size > 40) spoken.delete(spoken.keys().next().value as string);
    }
    return { ...voice, voice: voiceName };
  };
  if (voiceName === TTS_VOICE) {
    const cloud = await cloudSpeech(clean, apiKey);
    if (cloud) return keep(cloud);
  }
  if (Date.now() < geminiOffUntil) { lastTtsError += " gemini:cota"; return null; }
  let quota = 0;
  for (const model of TTS_MODELS) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        signal: AbortSignal.timeout(12000),
        body: JSON.stringify({
          contents: [{ parts: [{ text: `${TTS_STYLE}\n\n${clean}` }] }],
          generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } } },
        }),
      });
      if (!res.ok) {
        const detail = await res.text().catch(() => "");
        // Nome da cota esgotada (por minuto ou por dia), sem dados do pedido.
        const cota = /"quotaId":\s*"([^"]+)"/.exec(detail)?.[1] ?? "";
        lastTtsError += ` ${model}:${res.status}${cota ? "/" + cota : ""}`;
        if (res.status === 429) quota++;
        console.error("[brisa-tts]", model, res.status, detail.slice(0, 160));
        continue;
      }
      const json = await res.json();
      const part = json?.candidates?.[0]?.content?.parts?.find((p: Clinic) => p?.inlineData?.data);
      if (!part) continue;
      const rate = Number(/rate=(\d+)/.exec(part.inlineData.mimeType || "")?.[1]) || 24000;
      const audio = b64encode(wav(b64decode(part.inlineData.data), rate));
      await writeVoiceCache(voiceName, text, "wav", audio);
      return keep({ audio, model });
    } catch (e) {
      lastTtsError += ` ${model}:${e instanceof Error ? e.name : "erro"}`;
      console.error("[brisa-tts]", model, e instanceof Error ? e.name : "erro");
      // Estourou o tempo: o modelo seguinte é mais lento; melhor a tela falar logo pela voz do navegador.
      if (e instanceof Error && e.name === "TimeoutError") break;
    }
  }
  if (quota === TTS_MODELS.length) geminiOffUntil = Date.now() + 60_000;
  return null;
}
