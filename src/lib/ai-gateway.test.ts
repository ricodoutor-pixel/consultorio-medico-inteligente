import { describe, it, expect, vi } from "vitest";
import {
  createAiGatewayClient,
  GatewayError,
  resolveGoogleModel,
  buildGeminiModelChain,
  bytesToBase64,
} from "../../supabase/functions/_shared/ai-gateway-core";
import { createOtStreamParser } from "../../supabase/functions/_shared/ot-stream";

describe("Independent AI Gateway (direct Google Gemini primary)", () => {
  it("maps Lovable gateway aliases to direct Google AI Studio model IDs", () => {
    expect(resolveGoogleModel("google/gemini-3.8-flash")).toBe("gemini-2.5-flash");
    expect(resolveGoogleModel("google/gemini-3.5-pro")).toBe("gemini-2.5-pro");
    expect(resolveGoogleModel("google/gemini-3.0-flash-lite")).toBe("gemini-2.5-flash-lite");
    expect(resolveGoogleModel("google/gemini-2.5-flash")).toBe("gemini-2.5-flash");
    expect(buildGeminiModelChain("google/gemini-3.8-flash")).toEqual([
      "gemini-2.5-flash",
      "gemini-2.5-flash-lite",
      "gemini-2.0-flash",
    ]);
  });

  it("calls direct Gemini FIRST even when LOVABLE_API_KEY is also set, and strips Lovable-only reasoning param", async () => {
    const fetchMock = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const parsed = JSON.parse(String(init?.body || "{}"));
      expect(parsed.model).toBe("gemini-2.5-flash");
      expect(parsed.reasoning).toBeUndefined();
      return new Response(
        JSON.stringify({
          choices: [{ message: { role: "assistant", content: "Resposta clínica direta do Gemini." } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const client = createAiGatewayClient(
      () => ({ geminiApiKey: "AIza-test", lovableApiKey: "lov-test" }),
      fetchMock as unknown as typeof fetch,
    );

    const res = await client.generateChatCompletion({
      model: "google/gemini-3.8-flash",
      reasoning: { effort: "none" },
      messages: [{ role: "user", content: "Olá" }],
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain("generativelanguage.googleapis.com");
    expect(res.provider).toBe("gemini");
    expect(res.choices[0].message.content).toBe("Resposta clínica direta do Gemini.");
  });

  it("cascades to gemini-2.5-flash-lite when primary Gemini model returns HTTP 429", async () => {
    const calledModels: string[] = [];
    const fetchMock = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const parsed = JSON.parse(String(init?.body || "{}"));
      calledModels.push(parsed.model);
      if (parsed.model === "gemini-2.5-flash") {
        return new Response("rate limited", { status: 429 });
      }
      return new Response(
        JSON.stringify({
          choices: [{ message: { role: "assistant", content: "Fallback OK" } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const client = createAiGatewayClient(
      () => ({ geminiApiKey: "AIza-test" }),
      fetchMock as unknown as typeof fetch,
    );

    const res = await client.generateChatCompletion({
      model: "google/gemini-3.8-flash",
      messages: [{ role: "user", content: "Teste fallback" }],
    });

    expect(calledModels).toEqual(["gemini-2.5-flash", "gemini-2.5-flash-lite"]);
    expect(res.choices[0].message.content).toBe("Fallback OK");
  });

  it("streams OpenAI-compatible SSE directly from Gemini and integrates cleanly with createOtStreamParser", async () => {
    const encoder = new TextEncoder();
    const sseBody = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"Olá, "}}]}\n\n'));
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"como posso ajudar?"}}]}\n\n'));
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        controller.close();
      },
    });

    const fetchMock = vi.fn(async () => new Response(sseBody, { status: 200 }));
    const client = createAiGatewayClient(
      () => ({ geminiApiKey: "AIza-test" }),
      fetchMock as unknown as typeof fetch,
    );

    const handle = await client.streamChatCompletion({
      model: "google/gemini-3.8-flash",
      messages: [{ role: "user", content: "Oi" }],
    });

    expect(handle.provider).toBe("gemini");
    const response = handle.toResponse();
    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    const parse = createOtStreamParser();
    let fullText = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      fullText += parse(decoder.decode(value, { stream: true }));
    }
    expect(fullText).toBe("Olá, como posso ajudar?");
  });

  it("transcribes audio Blobs directly via Gemini generateContent inline_data without Lovable", async () => {
    const fetchMock = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      expect(String(url)).toContain("generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent");
      const parsed = JSON.parse(String(init?.body || "{}"));
      const inline = parsed.contents[0].parts[1].inline_data;
      expect(inline.mime_type).toBe("audio/webm");
      expect(inline.data).toBe(bytesToBase64(new Uint8Array([1, 2, 3, 4])));
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: "Paciente relata melhora da insônia." }] } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const client = createAiGatewayClient(
      () => ({ geminiApiKey: "AIza-test" }),
      fetchMock as unknown as typeof fetch,
    );

    const blob = new Blob([new Uint8Array([1, 2, 3, 4])], { type: "audio/webm;codecs=opus" });
    const out = await client.transcribeAudio({
      model: "google/gemini-3.5-transcribe",
      file: blob,
      language: "pt",
      response_format: "json",
    });
    expect(out.text).toBe("Paciente relata melhora da insônia.");
  });

  it("falls back to Lovable Gateway only when GEMINI_API_KEY is absent", async () => {
    const fetchMock = vi.fn(async (url: RequestInfo | URL) => {
      expect(String(url)).toBe("https://ai.gateway.lovable.dev/v1/chat/completions");
      return new Response(
        JSON.stringify({
          choices: [{ message: { role: "assistant", content: "Lovable fallback ok" } }],
        }),
        { status: 200 },
      );
    });

    const client = createAiGatewayClient(
      () => ({ lovableApiKey: "lov-only" }),
      fetchMock as unknown as typeof fetch,
    );

    const res = await client.generateChatCompletion({
      model: "google/gemini-3.8-flash",
      messages: [{ role: "user", content: "Ping" }],
    });
    expect(res.provider).toBe("lovable");
    expect(res.choices[0].message.content).toBe("Lovable fallback ok");
  });

  it("throws GatewayError with outcome=not_started when no provider is configured or auth fails", async () => {
    const emptyClient = createAiGatewayClient(() => ({}));
    try {
      await emptyClient.generateChatCompletion({ messages: [{ role: "user", content: "Hi" }] });
      expect.unreachable("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(GatewayError);
      expect((err as GatewayError).outcome).toBe("not_started");
      expect((err as GatewayError).toJSON().code).toBe("no_provider_configured");
    }
  });
});
