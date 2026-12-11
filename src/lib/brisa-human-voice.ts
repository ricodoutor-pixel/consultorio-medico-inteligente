/**
 * Voz humana da Enfª Brisa (Gemini, pela função brisa-voice-chat). A primeira frase sai sozinha para
 * começar a falar mais cedo; se o áudio não chegar a tempo, usa a voz do navegador (speakBrisa).
 */
import { supabase } from "@/integrations/supabase/client";
import { primeBrisaVoice, speakBrisa, stopBrisaVoice } from "@/lib/brisa-voice";

const WAIT_MS = 7000;
// WAV de 1 amostra em silêncio: tocado dentro do toque, libera o áudio no iPhone.
const SILENT = "data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAgD4AAAB9AAACABAAZGF0YQIAAAAAAA==";

let player: HTMLAudioElement | null = null;
let generation = 0;

/** Chame dentro do toque do botão. */
export function primeHumanVoice(): void {
  primeBrisaVoice();
  if (typeof Audio === "undefined") return;
  player ??= new Audio();
  player.src = SILENT;
  void player.play().catch(() => undefined);
}

export function stopHumanVoice(): void {
  generation++;
  stopBrisaVoice();
  if (player) { player.pause(); player.removeAttribute("src"); }
}

async function fetchAudio(text: string): Promise<string | null> {
  const timeout = new Promise<null>((r) => setTimeout(() => r(null), WAIT_MS));
  const call = supabase.functions.invoke("brisa-voice-chat", { body: { speak: text } })
    .then(({ data, error }) => (!error && data?.ok && data.audio ? `data:audio/wav;base64,${data.audio}` : null))
    .catch(() => null);
  return Promise.race([call, timeout]);
}

/** Primeira frase sozinha; o resto num segundo trecho. */
export function speechParts(text: string): string[] {
  const all = text.replace(/\s+/g, " ").trim();
  if (!all) return [];
  const first = all.match(/^.+?[.!?…](\s|$)/)?.[0].trim();
  const rest = first ? all.slice(first.length).trim() : "";
  return first && first.length >= 20 && rest ? [first, rest] : [all];
}

function play(src: string, gen: number): Promise<boolean> {
  return new Promise((resolve) => {
    if (!player || gen !== generation) return resolve(false);
    player.onended = () => resolve(true);
    player.onerror = () => resolve(false);
    player.src = src;
    player.play().catch(() => resolve(false));
  });
}

/** Fala com a voz do Gemini; onEnd ao terminar (ou ao cair para a voz do navegador). */
export function speakHuman(text: string, opts: { onStart?: () => void; onEnd?: () => void; onError?: () => void } = {}): void {
  const gen = ++generation;
  stopBrisaVoice();
  const parts = speechParts(text);
  const audios = parts.map(fetchAudio);
  const fallback = (from: number) => {
    const rest = parts.slice(from).join(" ");
    if (!rest) return opts.onEnd?.();
    if (!speakBrisa(rest, { onEnd: opts.onEnd, onError: opts.onError })) opts.onEnd?.();
  };
  void (async () => {
    for (let i = 0; i < parts.length; i++) {
      const src = await audios[i];
      if (gen !== generation) return;
      if (!src || !player) return fallback(i);
      if (i === 0) opts.onStart?.();
      if (!(await play(src, gen))) { if (gen === generation) fallback(i); return; }
    }
    if (gen === generation) opts.onEnd?.();
  })();
}
