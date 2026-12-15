import fs from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ADMIN_WAITING_KEY_STATUS, chirpVoiceName, isWhatsAppVoiceSafe, removeGreetingName, speechSafeText, voiceForAgent,
} from "../../supabase/functions/_shared/google-tts";

describe("voz neural das agentes (Google Chirp 3 HD)", () => {
  it("Brisa fala com Aoede e Clara com Kore, em pt-BR Chirp 3 HD", () => {
    expect(voiceForAgent("Brisa")).toBe("Aoede");
    expect(voiceForAgent("Enfª Clara")).toBe("Kore");
    expect(voiceForAgent("clara")).toBe("Kore");
    expect(voiceForAgent(undefined)).toBe("Aoede");
    expect(chirpVoiceName("Kore")).toBe("pt-BR-Chirp3-HD-Kore");
  });

  it("tira links, e-mails, CPF, telefones, emojis e markdown antes de ir ao Google", () => {
    const out = speechSafeText("**Oi!** 😊 Veja https://x.com/a e escreva para a@b.com. CPF 123.456.789-09, tel (11) 99999-8888. Valor R$ 30,00.");
    expect(out).not.toMatch(/https|@|123\.456|99999|\*|😊/);
    expect(out).toContain("30 reais");
    expect(speechSafeText("Enfª Brisa")).toBe("Enfermeira Brisa");
  });

  it("nota de voz no WhatsApp só para resposta curta sem assunto clínico", () => {
    expect(isWhatsAppVoiceSafe("Olá! Como posso ajudar você hoje?")).toBe(true);
    expect(isWhatsAppVoiceSafe("Para a sua dor, o médico pode avaliar.")).toBe(false);
    expect(isWhatsAppVoiceSafe("Seu exame ficou pronto.")).toBe(false);
    expect(isWhatsAppVoiceSafe("x".repeat(351))).toBe(false);
    expect(isWhatsAppVoiceSafe("Código 12345678")).toBe(false);
  });

  it("a saudação perde o nome da pessoa, mas não o nome da agente", () => {
    expect(removeGreetingName("Olá, Maria! Tudo bem?")).toBe("Olá! Tudo bem?");
    expect(removeGreetingName("Oi João, posso ajudar?")).toBe("Oi, posso ajudar?");
    expect(removeGreetingName("Olá! Sou Clara, assistente virtual.")).toBe("Olá! Sou Clara, assistente virtual.");
    expect(removeGreetingName("Olá, tudo bem?")).toBe("Olá, tudo bem?");
  });

  it("sem chave, o painel mostra o aviso combinado e o WhatsApp começa desligado", () => {
    expect(ADMIN_WAITING_KEY_STATUS).toBe("Voz neural pronta — aguardando chave GOOGLE_TTS_API_KEY");
    const sql = fs.readFileSync("supabase/migrations/20261215090000_brisa_neural_voice.sql", "utf8");
    expect(sql).toMatch(/neural_whatsapp_enabled boolean not null default false/);
    expect(sql).not.toMatch(/\bdrop\b|\bdelete\b|\btruncate\b/i);
  });

  it("o caminho antigo continua: ElevenLabs intacto e voz do Gemini como reserva", () => {
    const tts = fs.readFileSync("supabase/functions/brisa-tts-elevenlabs/index.ts", "utf8");
    expect(tts).toContain("api.elevenlabs.io");
    expect(tts).toContain('peek?.provider === "google"');
    const voice = fs.readFileSync("supabase/functions/_shared/brisa-clinic-voice.ts", "utf8");
    expect(voice).toContain("gemini-2.5-flash-preview-tts");
    expect(voice.indexOf("googleNeuralSpeech(")).toBeLessThan(voice.indexOf("for (const model of TTS_MODELS)"));
  });
});

describe("nota de voz da Brisa no WhatsApp", () => {
  it("o robô usa a mesma saudação fixa do servidor e pede o áudio pela função de voz pública", async () => {
    const { BRISA_WELCOME_VOICE } = await import("../../supabase/functions/_shared/google-tts");
    const responder = fs.readFileSync("scripts/agent_evolution_brisa_live_responder.mjs", "utf8");
    expect(responder).toContain(BRISA_WELCOME_VOICE);
    expect(responder).toContain("functions/v1/brisa-voice-chat");
    expect(responder).toContain("channel: 'whatsapp'");
    const fn = fs.readFileSync("supabase/functions/brisa-voice-chat/index.ts", "utf8");
    expect(fn).toContain('body.channel === "whatsapp"');
    expect(fn.indexOf("cfg.whatsapp")).toBeLessThan(fn.indexOf("isWhatsAppVoiceSafe(body.speak)"));
  });
});

describe("voz humana pelo Gemini (sem a chave do Google)", () => {
  it("frases fixas ficam guardadas; respostas comuns, não", async () => {
    const m = await import("../../supabase/functions/_shared/google-tts");
    expect(m.isFixedVoicePhrase(m.BRISA_INTRO_VOICE)).toBe(true);
    expect(m.isFixedVoicePhrase(m.EMERGENCY_VOICE)).toBe(true);
    expect(m.isFixedVoicePhrase(m.BRISA_WELCOME_VOICE)).toBe(true);
    expect(m.isFixedVoicePhrase("Olá, tudo bem com você?")).toBe(false);
  });

  it("WhatsApp cai para a voz do Gemini e o robô envia no formato certo", () => {
    const fn = fs.readFileSync("supabase/functions/brisa-voice-chat/index.ts", "utf8");
    expect(fn).toContain('mime: "audio/wav"');
    expect(fn).not.toContain('skipped: "missing_google_tts_key"');
    const responder = fs.readFileSync("scripts/agent_evolution_brisa_live_responder.mjs", "utf8");
    expect(responder).toContain("data.mime || 'audio/mpeg'");
    expect(responder).toContain("data:${mime};base64,");
    const clinic = fs.readFileSync("supabase/functions/_shared/clinic-agent.ts", "utf8");
    expect(clinic).toContain("await geminiSpeech(spoken");
  });
});
