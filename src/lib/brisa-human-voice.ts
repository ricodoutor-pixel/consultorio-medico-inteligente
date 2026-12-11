/**
 * Voz humana da Enfª Brisa (Gemini, pela função brisa-voice-chat): a mesma voz em todas as telas.
 * O texto é falado em trechos curtos, pedidos todos juntos, para começar cedo e nunca esperar demais.
 * Depois que a voz humana começou, ela nunca troca pela voz do navegador: se um trecho falhar,
 * tenta de novo e, se ainda falhar, para (o texto continua na tela). A voz do navegador só entra
 * quando a voz humana não sai nem no primeiro trecho.
 */
import { supabase } from "@/integrations/supabase/client";
import { primeBrisaVoice, speakBrisa, stopBrisaVoice } from "@/lib/brisa-voice";

const WAIT_MS = 12000;
const CHUNK_MAX = 200;
// WAV de 1 amostra em silêncio: tocado dentro do toque, libera o áudio no iPhone.
const SILENT = "data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAgD4AAAB9AAACABAAZGF0YQIAAAAAAA==";

let player: HTMLAudioElement | null = null;
let generation = 0;
const cache = new Map<string, Promise<string | null>>();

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

function request(text: string): Promise<string | null> {
  const timeout = new Promise<null>((r) => setTimeout(() => r(null), WAIT_MS));
  const call = supabase.functions.invoke("brisa-voice-chat", { body: { speak: text } })
    .then(({ data, error }) => (!error && data?.ok && data.audio ? `data:audio/wav;base64,${data.audio}` : null))
    .catch(() => null);
  return Promise.race([call, timeout]);
}

/** Áudio do trecho, guardado para frases que se repetem (instruções dos exames). */
function fetchAudio(text: string): Promise<string | null> {
  const hit = cache.get(text);
  if (hit) return hit;
  const p = request(text).then((src) => {
    if (!src) cache.delete(text);
    return src;
  });
  cache.set(text, p);
  if (cache.size > 60) cache.delete(cache.keys().next().value as string);
  return p;
}

/** Deixa prontas as frases fixas de uma tela, para a voz sair na hora certa. */
export function preloadHumanVoice(texts: string[]): void {
  for (const t of texts) for (const part of speechParts(t)) void fetchAudio(part);
}

/** Primeira frase sozinha (começa a falar mais cedo); o resto em trechos curtos, frase inteira. */
export function speechParts(text: string): string[] {
  const all = text.replace(/\s+/g, " ").trim();
  if (!all) return [];
  const sentences = all.match(/[^.!?…]+[.!?…]+["”']?(\s|$)|[^.!?…]+$/g)?.map((s) => s.trim()).filter(Boolean) ?? [all];
  const parts: string[] = [];
  for (const s of sentences) {
    const last = parts[parts.length - 1];
    const firstAlone = parts.length === 1 && parts[0].length >= 20 && parts[0] === sentences[0];
    if (last && !firstAlone && (last.length < 20 || last.length + s.length + 1 <= CHUNK_MAX)) parts[parts.length - 1] = `${last} ${s}`;
    else parts.push(s);
  }
  return parts;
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

/** Fala com a voz do Gemini; onEnd ao terminar. Mesma assinatura de uso que speakBrisa. */
export function speakHuman(text: string, opts: { onStart?: () => void; onEnd?: () => void; onError?: () => void } = {}): boolean {
  const gen = ++generation;
  stopBrisaVoice();
  const parts = speechParts(text);
  if (!parts.length) return false;
  player ??= typeof Audio === "undefined" ? null : new Audio();
  const audios = parts.map(fetchAudio);
  void (async () => {
    for (let i = 0; i < parts.length; i++) {
      let src = await audios[i];
      if (gen !== generation) return;
      if (!src) src = await fetchAudio(parts[i]); // segunda tentativa
      if (gen !== generation) return;
      if (src && player && i === 0) opts.onStart?.();
      if (!src || !player || !(await play(src, gen))) {
        if (gen !== generation) return;
        // Voz humana não saiu: no começo, fala pelo navegador; no meio, para sem trocar de voz.
        if (i === 0 && speakBrisa(text, { onStart: opts.onStart, onEnd: opts.onEnd, onError: opts.onError })) return;
        return opts.onEnd?.();
      }
    }
    if (gen === generation) opts.onEnd?.();
  })();
  return true;
}
