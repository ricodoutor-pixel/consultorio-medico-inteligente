import { supabase } from "@/integrations/supabase/client";
import type { AssistAccess } from "@/lib/phone-mirror";

/** Pergunta e resposta desta transmissão. Só na memória desta página. */
export interface Exchange {
  question: string;
  answer: string;
}

export type AssistReply = { answer: string; remaining: number } | { error: string };

export const MAX_QUESTION = 500;
const MAX_HISTORY = 4;

/** Congela o quadro que está na tela. É exatamente esta imagem que a pessoa confere e envia. */
export function captureFrame(video: HTMLVideoElement): string | null {
  if (!video.videoWidth) return null;
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  canvas.getContext("2d")!.drawImage(video, 0, 0);
  return canvas.toDataURL("image/jpeg", 0.85);
}

/** Envia uma imagem conferida e uma pergunta. A ponte confirma no banco que o celular ainda autoriza antes de repassar. */
export async function askClaude(access: AssistAccess, question: string, frame: string, history: Exchange[], signal: AbortSignal): Promise<AssistReply> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) return { error: "sign_in_required" };
  try {
    const response = await fetch(access.url, {
      method: "POST",
      signal,
      headers: { authorization: `Bearer ${data.session.access_token}`, "content-type": "application/json" },
      body: JSON.stringify({ session: access.session, question, image: frame.split(",")[1], history: history.slice(-MAX_HISTORY) }),
    });
    const reply = await response.json();
    return typeof reply.answer === "string" ? reply : { error: String(reply.error) };
  } catch {
    return { error: "assist_failed" };
  }
}
