/**
 * Voz neural do Google Cloud Text-to-Speech (Chirp 3 HD, pt-BR) para as agentes virtuais
 * (Enfª Brisa e Enfª Clara). Aceita a chave GOOGLE_TTS_API_KEY ou a conta de serviço
 * GOOGLE_TTS_SERVICE_ACCOUNT_JSON. Sem credencial, ou com o Google recusando, devolve null
 * e quem chamou continua com o texto ou com a voz que já usava: o atendimento nunca para.
 *
 * Privacidade: o texto passa por speechSafeText (sem links, e-mails, CPF, telefones ou números
 * longos) antes de ir ao Google. Nada é gravado aqui; o cache em memória guarda só frases curtas.
 */

declare const Deno: { env: { get(name: string): string | undefined } };

export type NeuralVoice = "Aoede" | "Kore" | "Leda";
export type NeuralEncoding = "LINEAR16" | "MP3" | "OGG_OPUS";

/** Voz de cada agente: Brisa = Aoede, Clara = Leda (troca pedida pelo dono em 15/12/2026). */
export const AGENT_VOICE: Record<string, NeuralVoice> = { brisa: "Aoede", clara: "Leda" };
const ALLOWED: ReadonlySet<string> = new Set(["Aoede", "Kore", "Leda"]);
export const SPEAKING_RATE = 1.02;
/** Respostas curtas que podem virar nota de voz no WhatsApp. */
export const WHATSAPP_VOICE_MAX = 350;

export const chirpVoiceName = (voice: NeuralVoice) => `pt-BR-Chirp3-HD-${voice}`;

export function voiceForAgent(agentName?: string | null): NeuralVoice {
  const key = String(agentName ?? "").replace(/^enf[ªa.]?\s*/i, "").trim().toLowerCase();
  return AGENT_VOICE[key] ?? "Aoede";
}

/** Limpa o texto para soar natural e não levar dados pessoais ao Google. */
export function speechSafeText(raw: string, max = 700): string {
  return String(raw ?? "")
    .replace(/https?:\/\/\S+|www\.\S+/gi, "")
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "")
    .replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, "")
    .replace(/\+?\(?\d{2,3}\)?[\s.-]?\d{4,5}[\s.-]?\d{4}\b/g, "")
    .replace(/\d{6,}/g, "")
    .replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}️]/gu, "")
    .replace(/[*_~`#>•|[\]]/g, " ")
    .replace(/\bEnf[ªa]\.?\s*/gi, "Enfermeira ")
    .replace(/\bDr[ªa]\.?\s*/gi, "Doutora ")
    .replace(/\bDr\.?\s*/gi, "Doutor ")
    .replace(/R\$\s*(\d{1,3}(?:\.\d{3})*)(?:,00)?\b/g, (_m, n) => `${String(n).replace(/\./g, "")} reais`)
    .replace(/R\$\s*(\d+),(\d{2})\b/g, (_m, r, c) => (c === "00" ? `${r} reais` : `${r} reais e ${c} centavos`))
    .replace(/\s+([,.!?;:])/g, "$1")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

const CLINICAL = /\b(dor|dores|remédio|remedio|medicament|medicação|medicacao|dose|mg|ml|gotas|receita|prescri|diagn|exame|resultado|sintoma|doença|doenca|cid|cannabis|cbd|thc|óleo|oleo|ansiedade|depress|insônia|insonia|epilep|autis|parkinson|fibromialg|câncer|cancer|gestante|grávida|gravida|pressão|pressao|diabet|cirurgia|internação|internacao|crise|suic)/i;

/**
 * Pode virar nota de voz no WhatsApp? Só respostas curtas, sem termos clínicos e sem números
 * longos. Saudação "Olá, Nome" perde o nome antes da síntese (removeGreetingName).
 */
export function isWhatsAppVoiceSafe(text: string): boolean {
  const t = String(text ?? "");
  if (!t.trim() || t.length > WHATSAPP_VOICE_MAX) return false;
  if (CLINICAL.test(t)) return false;
  if (/\d{6,}|\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/.test(t)) return false;
  return true;
}

export function removeGreetingName(text: string): string {
  return String(text ?? "").replace(
    /^(\s*(?:[Oo]lá|[Oo]la|[Oo]i|[Bb]om dia|[Bb]oa tarde|[Bb]oa noite)),?\s+(?!(?:Sou|Eu|Tudo|Aqui|Que)\b)[A-ZÀ-Ú][a-zà-ú]+\s*([,!.])/u,
    "$1$2",
  );
}

type Cred = { kind: "api_key"; key: string } | { kind: "service_account"; email: string; pem: string } | null;

function credential(): Cred {
  const key = (Deno.env.get("GOOGLE_TTS_API_KEY") || "").trim();
  if (key) return { kind: "api_key", key };
  const raw = (Deno.env.get("GOOGLE_TTS_SERVICE_ACCOUNT_JSON") || "").trim();
  if (raw) {
    try {
      const j = JSON.parse(raw);
      if (j?.client_email && j?.private_key) return { kind: "service_account", email: j.client_email, pem: j.private_key };
    } catch { /* JSON inválido: tratado como sem credencial */ }
  }
  return null;
}

/** Diagnóstico para o painel, sem valores: o que há em cada credencial. */
export function googleTtsCredentialDiagnosis(): string {
  if ((Deno.env.get("GOOGLE_TTS_API_KEY") || "").trim()) return "chave GOOGLE_TTS_API_KEY presente";
  const raw = (Deno.env.get("GOOGLE_TTS_SERVICE_ACCOUNT_JSON") || "").trim();
  if (!raw) return "sem GOOGLE_TTS_API_KEY e sem conta de serviço";
  try {
    const j = JSON.parse(raw);
    if (!j?.client_email || !j?.private_key) return "conta de serviço guardada, mas sem client_email ou private_key";
    return "conta de serviço válida";
  } catch {
    return `conta de serviço guardada, mas não é um JSON válido (${raw.length} caracteres)`;
  }
}

/** Qual credencial existe (nunca o valor). */
export function googleTtsCredentialKind(): "api_key" | "service_account" | null {
  return credential()?.kind ?? null;
}

/** Motivo da última falha (código HTTP / motivo do Google), para o painel do admin. */
export let lastGoogleTtsError = "";
let offUntil = 0;
let token: { value: string; exp: number } | null = null;

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const textB64url = (s: string) => b64url(new TextEncoder().encode(s));

async function serviceAccountToken(email: string, pem: string): Promise<string | null> {
  if (token && Date.now() < token.exp) return token.value;
  const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${textB64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${textB64url(JSON.stringify({
    iss: email, scope: "https://www.googleapis.com/auth/cloud-platform",
    aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600,
  }))}`;
  const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(unsigned)));
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    signal: AbortSignal.timeout(6000),
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${b64url(sig)}` }),
  });
  if (!res.ok) { lastGoogleTtsError = `oauth:${res.status}`; return null; }
  const j = await res.json();
  if (!j?.access_token) return null;
  token = { value: j.access_token, exp: Date.now() + Math.max(60, Number(j.expires_in || 3600) - 300) * 1000 };
  return token.value;
}

const memo = new Map<string, string>();

/**
 * Texto → áudio em base64 (LINEAR16 já vem com cabeçalho WAV). null sem credencial, com o Google
 * recusando ou depois de 7 s: quem chama segue com o caminho antigo.
 */
export async function googleNeuralSpeech(
  text: string,
  voice: NeuralVoice = "Aoede",
  encoding: NeuralEncoding = "LINEAR16",
): Promise<{ audio: string; voice: string; encoding: NeuralEncoding } | null> {
  const cred = credential();
  const clean = speechSafeText(text);
  if (!cred || !clean) return null;
  if (Date.now() < offUntil) return null;
  const name = chirpVoiceName(ALLOWED.has(voice) ? voice : "Aoede");
  const memoKey = `${name}:${encoding}:${clean}`;
  const hit = memo.get(memoKey);
  if (hit) return { audio: hit, voice: name, encoding };
  try {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (cred.kind === "api_key") headers["x-goog-api-key"] = cred.key;
    else {
      const bearer = await serviceAccountToken(cred.email, cred.pem);
      if (!bearer) { offUntil = Date.now() + 2 * 60_000; return null; }
      headers.Authorization = `Bearer ${bearer}`;
    }
    const res = await fetch("https://texttospeech.googleapis.com/v1/text:synthesize", {
      method: "POST",
      headers,
      signal: AbortSignal.timeout(7000),
      body: JSON.stringify({
        input: { text: clean },
        voice: { languageCode: "pt-BR", name },
        audioConfig: {
          audioEncoding: encoding,
          speakingRate: SPEAKING_RATE,
          ...(encoding === "LINEAR16" ? { sampleRateHertz: 24000 } : {}),
        },
      }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      const why = /"reason":\s*"([A-Z_]+)"/.exec(detail)?.[1];
      lastGoogleTtsError = `${cred.kind}:${res.status}${why ? "/" + why : ""}`;
      if (res.status === 401 || res.status === 403 || res.status === 429) offUntil = Date.now() + 2 * 60_000;
      return null;
    }
    const j = await res.json();
    if (!j?.audioContent) return null;
    lastGoogleTtsError = "";
    if (clean.length <= 220) {
      memo.set(memoKey, j.audioContent);
      if (memo.size > 40) memo.delete(memo.keys().next().value as string);
    }
    return { audio: j.audioContent, voice: name, encoding };
  } catch (e) {
    lastGoogleTtsError = `${cred.kind}:${e instanceof Error ? e.name : "erro"}`;
    return null;
  }
}

/** Chirp 3 HD custa cerca de US$ 30 por milhão de caracteres (~R$ 0,00017 por caractere). */
export const GOOGLE_TTS_COST_BRL_PER_CHAR = 0.00017;

export const ADMIN_WAITING_KEY_STATUS = "Voz neural pronta — aguardando chave GOOGLE_TTS_API_KEY";

export type VoiceConfig = { whatsapp: boolean; web: boolean };
let voiceConfigCache: { at: number; value: VoiceConfig } | null = null;

/**
 * Chaves do admin em brisa_audio_config (lidas pelo servidor, cache de 60 s):
 * whatsapp = nota de voz nas boas-vindas e respostas curtas (padrão desligado);
 * web = botão "Ouvir resposta" no chat do site (padrão ligado).
 */
export async function loadVoiceConfig(): Promise<VoiceConfig> {
  if (voiceConfigCache && Date.now() - voiceConfigCache.at < 60_000) return voiceConfigCache.value;
  const fallback: VoiceConfig = { whatsapp: false, web: true };
  const url = Deno.env.get("SUPABASE_URL") || "";
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!url || !key) return fallback;
  try {
    const res = await fetch(`${url}/rest/v1/brisa_audio_config?id=eq.true&select=neural_whatsapp_enabled,web_listen_enabled`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(4000),
    });
    const row = res.ok ? (await res.json())?.[0] : null;
    const value: VoiceConfig = row
      ? { whatsapp: row.neural_whatsapp_enabled === true, web: row.web_listen_enabled !== false }
      : fallback;
    voiceConfigCache = { at: Date.now(), value };
    return value;
  } catch {
    return fallback;
  }
}

/** Saudação fixa da Enfª Brisa em nota de voz (frase institucional, sem dado de ninguém). */
export const BRISA_WELCOME_VOICE = "Olá! Eu sou a Enfermeira Brisa, assistente virtual da Planta y Raiz. Pode me contar, por escrito, como posso ajudar.";
/** Apresentação usada nas amostras de voz e na abertura do chat por voz. */
export const BRISA_INTRO_VOICE = "Olá! Eu sou a Enfª Brisa, assistente virtual da Planta y Raiz. Como posso te ajudar hoje?";
/** Aviso fixo de emergência. */
export const EMERGENCY_VOICE = "Se for uma emergência, ligue agora para o 192, o SAMU, ou vá ao pronto-socorro mais próximo.";

const FIXED_VOICE_PHRASES = [BRISA_WELCOME_VOICE, BRISA_INTRO_VOICE, EMERGENCY_VOICE].map((t) => speechSafeText(t));

/** Frase fixa da plataforma? Só essas ficam guardadas para sempre (sem dado de ninguém). */
export function isFixedVoicePhrase(text: string): boolean {
  const clean = speechSafeText(text);
  return FIXED_VOICE_PHRASES.includes(clean);
}

const VOICE_CACHE_BUCKET = "brisa-voice-cache";

async function voiceCachePath(voice: string, text: string, ext: string): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(speechSafeText(text)));
  return `${voice}/${[...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("")}.${ext}`;
}

function storageAuth(): { url: string; key: string } | null {
  const url = Deno.env.get("SUPABASE_URL") || "";
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  return url && key ? { url, key } : null;
}

/** Áudio guardado de uma frase fixa (base64) ou null. */
export async function readVoiceCache(voice: string, text: string, ext: "wav" | "mp3"): Promise<string | null> {
  const auth = storageAuth();
  if (!auth || !isFixedVoicePhrase(text)) return null;
  try {
    const res = await fetch(`${auth.url}/storage/v1/object/${VOICE_CACHE_BUCKET}/${await voiceCachePath(voice, text, ext)}`, {
      headers: { apikey: auth.key, Authorization: `Bearer ${auth.key}` },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
  } catch {
    return null;
  }
}

/** Guarda o áudio de uma frase fixa; erro aqui nunca afeta a fala. */
export async function writeVoiceCache(voice: string, text: string, ext: "wav" | "mp3", audioB64: string): Promise<void> {
  const auth = storageAuth();
  if (!auth || !isFixedVoicePhrase(text)) return;
  try {
    await fetch(`${auth.url}/storage/v1/object/${VOICE_CACHE_BUCKET}/${await voiceCachePath(voice, text, ext)}`, {
      method: "POST",
      headers: {
        apikey: auth.key, Authorization: `Bearer ${auth.key}`, "x-upsert": "true",
        "Content-Type": ext === "wav" ? "audio/wav" : "audio/mpeg",
      },
      body: Uint8Array.from(atob(audioB64), (c) => c.charCodeAt(0)),
      signal: AbortSignal.timeout(5000),
    });
  } catch { /* sem cache, segue */ }
}
