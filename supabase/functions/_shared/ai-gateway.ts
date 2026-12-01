/**
 * Deno Edge Function entry point for the independent AI Gateway.
 * Uses direct Google Gemini (`GEMINI_API_KEY` / `GOOGLE_GENERATIVE_AI_API_KEY`) as primary
 * and optionally falls back to `LOVABLE_API_KEY` only if configured.
 *
 * Drop-in replacement for `npm:@lovable.dev/ai-gateway@0.1.11`.
 */

import {
  createAiGatewayClient,
  GatewayError,
  resolveGoogleModel,
  buildGeminiModelChain,
  type ChatCompletionParams,
  type ChatCompletionOptions,
  type ChatCompletionResponse,
  type StreamCompletionHandle,
  type TranscribeAudioParams,
} from "./ai-gateway-core.ts";

function readDenoAiEnv() {
  return {
    geminiApiKey:
      Deno.env.get("GOOGLE_GENERATIVE_AI_API_KEY") ||
      Deno.env.get("GEMINI_API_KEY") ||
      "",
    lovableApiKey: "", // gateway do Lovable desligado: só Gemini direto
  };
}

const defaultClient = createAiGatewayClient(readDenoAiEnv);

export const generateChatCompletion = defaultClient.generateChatCompletion;
export const streamChatCompletion = defaultClient.streamChatCompletion;
export const transcribeAudio = defaultClient.transcribeAudio;

export {
  GatewayError,
  resolveGoogleModel,
  buildGeminiModelChain,
  createAiGatewayClient,
};
export type {
  ChatCompletionParams,
  ChatCompletionOptions,
  ChatCompletionResponse,
  StreamCompletionHandle,
  TranscribeAudioParams,
};
