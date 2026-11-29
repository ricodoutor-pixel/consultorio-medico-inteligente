/**
 * Independent AI Gateway Core — Direct Google Gemini primary, optional Lovable fallback.
 * Pure TypeScript (no global Deno calls) so it can be unit-tested in Node/Vitest
 * and imported directly by Deno Edge Functions via `./ai-gateway.ts`.
 */

export type GatewayOutcome = "not_started" | "unknown" | "failed";

export class GatewayError extends Error {
  readonly code: string;
  readonly httpStatus?: number;
  readonly outcome: GatewayOutcome;
  readonly provider?: string;
  readonly detail?: string;

  constructor(
    message: string,
    opts: {
      code: string;
      httpStatus?: number;
      outcome?: GatewayOutcome;
      provider?: string;
      detail?: string;
    },
  ) {
    super(message);
    this.name = "GatewayError";
    this.code = opts.code;
    this.httpStatus = opts.httpStatus;
    this.outcome = opts.outcome ?? "failed";
    this.provider = opts.provider;
    this.detail = opts.detail;
  }

  toJSON() {
    return {
      name: this.name,
      message: this.message,
      code: this.code,
      httpStatus: this.httpStatus,
      outcome: this.outcome,
      provider: this.provider,
    };
  }
}

export interface ChatMessage {
  role: string;
  content: unknown;
}

export interface ChatCompletionParams {
  model?: string;
  messages: ChatMessage[];
  temperature?: number;
  top_p?: number;
  max_tokens?: number;
  reasoning?: { effort?: string };
  response_format?: unknown;
  stream?: boolean;
}

export interface ChatCompletionOptions {
  metadata?: Record<string, unknown>;
}

export interface ChatCompletionResponse {
  id?: string;
  model?: string;
  provider?: "gemini" | "lovable";
  choices: Array<{
    index?: number;
    message: {
      role: string;
      content: string;
    };
    finish_reason?: string | null;
  }>;
}

export interface StreamCompletionHandle {
  toResponse(): Response;
  provider: "gemini" | "lovable";
  model: string;
}

export interface TranscribeAudioParams {
  model?: string;
  file: Blob;
  language?: string;
  response_format?: "json" | "text";
  prompt?: string;
}

export interface AiGatewayEnv {
  geminiApiKey?: string;
  lovableApiKey?: string;
  geminiOpenAiUrl?: string;
  geminiNativeBaseUrl?: string;
  lovableGatewayBaseUrl?: string;
}

export const DEFAULT_GEMINI_OPENAI_URL =
  "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
export const DEFAULT_GEMINI_NATIVE_BASE_URL =
  "https://generativelanguage.googleapis.com/v1beta/models";
export const DEFAULT_LOVABLE_GATEWAY_BASE_URL =
  "https://ai.gateway.lovable.dev/v1";

export const GEMINI_FALLBACK_MODELS = [
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
  "gemini-2.0-flash",
] as const;

/**
 * Maps Lovable gateway aliases (e.g. "google/gemini-3.8-flash") to real
 * Google AI Studio model IDs accepted by generativelanguage.googleapis.com.
 */
export function resolveGoogleModel(requestedModel?: string): string {
  const cleaned = String(requestedModel || "gemini-2.5-flash")
    .trim()
    .replace(/^google\//i, "");
  if (!cleaned) return "gemini-2.5-flash";
  if (/^gemini-3/i.test(cleaned)) {
    if (/pro/i.test(cleaned)) return "gemini-2.5-pro";
    if (/lite/i.test(cleaned)) return "gemini-2.5-flash-lite";
    return "gemini-2.5-flash";
  }
  return cleaned;
}

/**
 * Builds an ordered list of direct Gemini models to try without duplicates.
 */
export function buildGeminiModelChain(requestedModel?: string): string[] {
  const primary = resolveGoogleModel(requestedModel);
  return Array.from(new Set([primary, ...GEMINI_FALLBACK_MODELS]));
}

/**
 * Safe chunked ArrayBuffer -> base64 encoder (avoids call-stack overflow on large audio Blobs).
 */
export function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function classifyHttpOutcome(status: number): GatewayOutcome {
  if (status === 400 || status === 401 || status === 402 || status === 403 || status === 404 || status === 429) {
    return "not_started";
  }
  return "unknown";
}

function isRetryableStatus(status: number): boolean {
  return status === 404 || status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

function buildOpenAiPayload(
  params: ChatCompletionParams,
  model: string,
  includeReasoning: boolean,
  stream: boolean,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    model,
    messages: params.messages,
  };
  if (typeof params.temperature === "number") payload.temperature = params.temperature;
  if (typeof params.top_p === "number") payload.top_p = params.top_p;
  if (typeof params.max_tokens === "number") payload.max_tokens = params.max_tokens;
  if (params.response_format) payload.response_format = params.response_format;
  if (includeReasoning && params.reasoning) payload.reasoning = params.reasoning;
  if (stream) payload.stream = true;
  return payload;
}

function resolveProviders(env: AiGatewayEnv): Array<"gemini" | "lovable"> {
  const providers: Array<"gemini" | "lovable"> = [];
  if (env.geminiApiKey) providers.push("gemini");
  if (env.lovableApiKey) providers.push("lovable");
  return providers;
}

export function createAiGatewayClient(
  getEnv: () => AiGatewayEnv,
  fetchFn: typeof fetch = fetch,
) {
  async function generateChatCompletion(
    params: ChatCompletionParams,
    _opts?: ChatCompletionOptions,
  ): Promise<ChatCompletionResponse> {
    const env = getEnv();
    const providers = resolveProviders(env);
    if (providers.length === 0) {
      throw new GatewayError("Nenhum provedor de IA configurado (GEMINI_API_KEY ausente).", {
        code: "no_provider_configured",
        httpStatus: 500,
        outcome: "not_started",
      });
    }

    let lastError: GatewayError | null = null;

    for (const provider of providers) {
      if (provider === "gemini") {
        const url = env.geminiOpenAiUrl || DEFAULT_GEMINI_OPENAI_URL;
        const models = buildGeminiModelChain(params.model);
        for (const model of models) {
          try {
            const res = await fetchFn(url, {
              method: "POST",
              headers: {
                Authorization: `Bearer ${env.geminiApiKey}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify(buildOpenAiPayload(params, model, false, false)),
            });
            if (res.ok) {
              const data = (await res.json()) as ChatCompletionResponse;
              return { ...data, model: data.model || model, provider: "gemini" };
            }
            const errText = await res.text().catch(() => "");
            lastError = new GatewayError(`Gemini HTTP ${res.status}`, {
              code: `gemini_http_${res.status}`,
              httpStatus: res.status,
              outcome: classifyHttpOutcome(res.status),
              provider: "gemini",
              detail: errText.slice(0, 400),
            });
            if (!isRetryableStatus(res.status)) break;
          } catch (err) {
            lastError = new GatewayError(`Gemini network error: ${(err as Error)?.message || String(err)}`, {
              code: "gemini_network_error",
              outcome: "unknown",
              provider: "gemini",
            });
          }
        }
      } else {
        const baseUrl = (env.lovableGatewayBaseUrl || DEFAULT_LOVABLE_GATEWAY_BASE_URL).replace(/\/+$/, "");
        const rawModel = String(params.model || "google/gemini-3.8-flash");
        const model = rawModel.startsWith("google/") ? rawModel : `google/${rawModel}`;
        try {
          const res = await fetchFn(`${baseUrl}/chat/completions`, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${env.lovableApiKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(buildOpenAiPayload(params, model, true, false)),
          });
          if (res.ok) {
            const data = (await res.json()) as ChatCompletionResponse;
            return { ...data, model: data.model || model, provider: "lovable" };
          }
          const errText = await res.text().catch(() => "");
          lastError = new GatewayError(`Lovable Gateway HTTP ${res.status}`, {
            code: `lovable_http_${res.status}`,
            httpStatus: res.status,
            outcome: classifyHttpOutcome(res.status),
            provider: "lovable",
            detail: errText.slice(0, 400),
          });
        } catch (err) {
          lastError = new GatewayError(`Lovable network error: ${(err as Error)?.message || String(err)}`, {
            code: "lovable_network_error",
            outcome: "unknown",
            provider: "lovable",
          });
        }
      }
    }

    throw lastError ??
      new GatewayError("Falha ao gerar resposta de IA.", {
        code: "generation_failed",
        httpStatus: 502,
        outcome: "failed",
      });
  }

  async function streamChatCompletion(
    params: ChatCompletionParams,
    _opts?: ChatCompletionOptions,
  ): Promise<StreamCompletionHandle> {
    const env = getEnv();
    const providers = resolveProviders(env);
    if (providers.length === 0) {
      throw new GatewayError("Nenhum provedor de IA configurado (GEMINI_API_KEY ausente).", {
        code: "no_provider_configured",
        httpStatus: 500,
        outcome: "not_started",
      });
    }

    let lastError: GatewayError | null = null;

    for (const provider of providers) {
      if (provider === "gemini") {
        const url = env.geminiOpenAiUrl || DEFAULT_GEMINI_OPENAI_URL;
        const models = buildGeminiModelChain(params.model);
        for (const model of models) {
          try {
            const res = await fetchFn(url, {
              method: "POST",
              headers: {
                Authorization: `Bearer ${env.geminiApiKey}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify(buildOpenAiPayload(params, model, false, true)),
            });
            if (res.ok && res.body) {
              return {
                provider: "gemini",
                model,
                toResponse: () =>
                  new Response(res.body, {
                    status: 200,
                    headers: { "Content-Type": "text/event-stream" },
                  }),
              };
            }
            const errText = await res.text().catch(() => "");
            lastError = new GatewayError(`Gemini stream HTTP ${res.status}`, {
              code: `gemini_stream_http_${res.status}`,
              httpStatus: res.status,
              outcome: classifyHttpOutcome(res.status),
              provider: "gemini",
              detail: errText.slice(0, 400),
            });
            if (!isRetryableStatus(res.status)) break;
          } catch (err) {
            lastError = new GatewayError(`Gemini stream network error: ${(err as Error)?.message || String(err)}`, {
              code: "gemini_stream_network_error",
              outcome: "unknown",
              provider: "gemini",
            });
          }
        }
      } else {
        const baseUrl = (env.lovableGatewayBaseUrl || DEFAULT_LOVABLE_GATEWAY_BASE_URL).replace(/\/+$/, "");
        const rawModel = String(params.model || "google/gemini-3.8-flash");
        const model = rawModel.startsWith("google/") ? rawModel : `google/${rawModel}`;
        try {
          const res = await fetchFn(`${baseUrl}/chat/completions`, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${env.lovableApiKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(buildOpenAiPayload(params, model, true, true)),
          });
          if (res.ok && res.body) {
            return {
              provider: "lovable",
              model,
              toResponse: () =>
                new Response(res.body, {
                  status: 200,
                  headers: { "Content-Type": "text/event-stream" },
                }),
            };
          }
          const errText = await res.text().catch(() => "");
          lastError = new GatewayError(`Lovable stream HTTP ${res.status}`, {
            code: `lovable_stream_http_${res.status}`,
            httpStatus: res.status,
            outcome: classifyHttpOutcome(res.status),
            provider: "lovable",
            detail: errText.slice(0, 400),
          });
        } catch (err) {
          lastError = new GatewayError(`Lovable stream network error: ${(err as Error)?.message || String(err)}`, {
            code: "lovable_stream_network_error",
            outcome: "unknown",
            provider: "lovable",
          });
        }
      }
    }

    throw lastError ??
      new GatewayError("Falha ao iniciar stream de IA.", {
        code: "stream_failed",
        httpStatus: 502,
        outcome: "failed",
      });
  }

  async function transcribeAudio(
    params: TranscribeAudioParams,
  ): Promise<{ text: string }> {
    const env = getEnv();
    const providers = resolveProviders(env);
    if (providers.length === 0) {
      throw new GatewayError("Nenhum provedor de transcrição configurado (GEMINI_API_KEY ausente).", {
        code: "no_provider_configured",
        httpStatus: 500,
        outcome: "not_started",
      });
    }

    let lastError: GatewayError | null = null;
    const lang = params.language || "pt";
    const instruction =
      params.prompt ||
      `Transcreva fielmente este áudio em idioma "${lang}" (português do Brasil quando "pt"), mantendo exatamente termos clínicos, sintomas, medicamentos e números ditos. Retorne APENAS o texto transcrito, sem comentários, títulos ou markdown. Se não houver fala audível, retorne string vazia.`;

    for (const provider of providers) {
      if (provider === "gemini") {
        const nativeBase = (env.geminiNativeBaseUrl || DEFAULT_GEMINI_NATIVE_BASE_URL).replace(/\/+$/, "");
        const buf = new Uint8Array(await params.file.arrayBuffer());
        const b64 = bytesToBase64(buf);
        const mimeType = (params.file.type || "audio/webm").split(";")[0].trim() || "audio/webm";
        const models = ["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.0-flash"];

        for (const model of models) {
          try {
            const url = `${nativeBase}/${model}:generateContent?key=${encodeURIComponent(env.geminiApiKey || "")}`;
            const res = await fetchFn(url, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                contents: [
                  {
                    role: "user",
                    parts: [
                      { text: instruction },
                      { inline_data: { mime_type: mimeType, data: b64 } },
                    ],
                  },
                ],
                generationConfig: {
                  temperature: 0.0,
                },
              }),
            });
            if (res.ok) {
              const data = await res.json();
              const parts = data?.candidates?.[0]?.content?.parts;
              const text = Array.isArray(parts)
                ? parts.map((p: { text?: string }) => p?.text || "").join("").trim()
                : "";
              return { text };
            }
            const errText = await res.text().catch(() => "");
            lastError = new GatewayError(`Gemini transcribe HTTP ${res.status}`, {
              code: `gemini_transcribe_http_${res.status}`,
              httpStatus: res.status,
              outcome: classifyHttpOutcome(res.status),
              provider: "gemini",
              detail: errText.slice(0, 400),
            });
            if (!isRetryableStatus(res.status)) break;
          } catch (err) {
            lastError = new GatewayError(`Gemini transcribe network error: ${(err as Error)?.message || String(err)}`, {
              code: "gemini_transcribe_network_error",
              outcome: "unknown",
              provider: "gemini",
            });
          }
        }
      } else {
        const baseUrl = (env.lovableGatewayBaseUrl || DEFAULT_LOVABLE_GATEWAY_BASE_URL).replace(/\/+$/, "");
        try {
          const fd = new FormData();
          fd.append("file", params.file, "audio.webm");
          fd.append("model", params.model || "google/gemini-3.5-transcribe");
          if (params.language) fd.append("language", params.language);
          if (params.response_format) fd.append("response_format", params.response_format);
          const res = await fetchFn(`${baseUrl}/audio/transcriptions`, {
            method: "POST",
            headers: { Authorization: `Bearer ${env.lovableApiKey}` },
            body: fd,
          });
          if (res.ok) {
            const ct = res.headers.get("content-type") || "";
            if (ct.includes("application/json")) {
              const data = await res.json();
              return { text: String(data?.text ?? "").trim() };
            }
            return { text: (await res.text()).trim() };
          }
          const errText = await res.text().catch(() => "");
          lastError = new GatewayError(`Lovable transcribe HTTP ${res.status}`, {
            code: `lovable_transcribe_http_${res.status}`,
            httpStatus: res.status,
            outcome: classifyHttpOutcome(res.status),
            provider: "lovable",
            detail: errText.slice(0, 400),
          });
        } catch (err) {
          lastError = new GatewayError(`Lovable transcribe network error: ${(err as Error)?.message || String(err)}`, {
            code: "lovable_transcribe_network_error",
            outcome: "unknown",
            provider: "lovable",
          });
        }
      }
    }

    throw lastError ??
      new GatewayError("Falha ao transcrever áudio.", {
        code: "transcribe_failed",
        httpStatus: 502,
        outcome: "failed",
      });
  }

  return {
    generateChatCompletion,
    streamChatCompletion,
    transcribeAudio,
  };
}
