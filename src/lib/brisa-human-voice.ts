/**
 * Voz humana da Enfª Brisa (voz Aoede do Google, pela função brisa-voice-chat): a mesma voz em todas
 * as telas. Cada resposta vira um único áudio (só texto muito longo é dividido), para gastar poucos
 * pedidos da cota do Google. A voz nunca troca no meio de uma resposta: se a voz humana não sair, a
 * resposta inteira vai pela voz do navegador, e esta continua por alguns minutos, para a conversa
 * não ficar alternando entre duas vozes.
 */
import { supabase } from "@/integrations/supabase/client";
import { primeBrisaVoice, speakBrisa, stopBrisaVoice } from "@/lib/brisa-voice";

const WAIT_MS = 6000;
const CHUNK_MAX = 600;
/** Acima disto, a primeira frase vira um áudio separado (começa a tocar mais cedo). */
const FIRST_SPLIT = 220;
/** Depois de uma falha da voz humana, usa só a voz do navegador por este tempo. */
const PAUSE_MS = 10 * 60_000;
// WAV de 1 amostra em silêncio: tocado dentro do toque, libera o áudio no iPhone.
const SILENT = "data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAgD4AAAB9AAACABAAZGF0YQIAAAAAAA==";

let player: HTMLAudioElement | null = null;
let generation = 0;
let humanPausedUntil = 0;
const cache = new Map<string, string>();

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

async function fetchAudio(text: string, agent = "brisa"): Promise<string | null> {
  const key = `${agent}:${text}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const timeout = new Promise<null>((r) => setTimeout(() => r(null), WAIT_MS));
  const call = supabase.functions.invoke("brisa-voice-chat", { body: { speak: text, agent } })
    .then(({ data, error }) => (!error && data?.ok && data.audio ? `data:audio/wav;base64,${data.audio}` : null))
    .catch(() => null);
  const src = await Promise.race([call, timeout]);
  if (src && text.length <= 220) {
    cache.set(key, src);
    if (cache.size > 30) cache.delete(cache.keys().next().value as string);
  }
  return src;
}

/** Um trecho por resposta; texto longo é dividido em frases inteiras de até CHUNK_MAX caracteres. */
export function speechParts(text: string): string[] {
  const all = text.replace(/\s+/g, " ").trim();
  if (!all) return [];
  if (all.length <= FIRST_SPLIT) return [all];
  const sentences = all.match(/[^.!?…]+[.!?…]+["”']?(\s|$)|[^.!?…]+$/g)?.map((s) => s.trim()).filter(Boolean) ?? [all];
  // Resposta longa: a primeira frase vai sozinha, para a voz começar logo; o resto segue em blocos.
  const head = sentences.length > 1 && sentences[0].length <= CHUNK_MAX ? [sentences.shift() as string] : [];
  const rest: string[] = [];
  for (const s of sentences) {
    const last = rest[rest.length - 1];
    if (last && last.length + s.length + 1 <= CHUNK_MAX) rest[rest.length - 1] = `${last} ${s}`;
    else rest.push(s);
  }
  return [...head, ...rest];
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

/** agent: "brisa" (voz Aoede) ou "clara" (voz Leda). */
type SpeakOpts = { onStart?: () => void; onEnd?: () => void; onError?: () => void; agent?: string };

function browserVoice(text: string, opts: SpeakOpts): boolean {
  if (speakBrisa(text, { onStart: opts.onStart, onEnd: opts.onEnd, onError: opts.onError })) return true;
  opts.onEnd?.();
  return false;
}

/** Fala com a voz humana; onEnd ao terminar. Mesma forma de uso que speakBrisa. */
export function speakHuman(text: string, opts: SpeakOpts = {}): boolean {
  const gen = ++generation;
  stopBrisaVoice();
  const parts = speechParts(text);
  if (!parts.length) return false;
  if (Date.now() < humanPausedUntil) return browserVoice(text, opts);
  player ??= typeof Audio === "undefined" ? null : new Audio();
  const audios = parts.map((p) => fetchAudio(p, (opts.agent || "brisa").toLowerCase()));
  void (async () => {
    for (let i = 0; i < parts.length; i++) {
      const src = await audios[i];
      if (gen !== generation) return;
      if (src && player && i === 0) opts.onStart?.();
      if (!src || !player || !(await play(src, gen))) {
        if (gen !== generation) return;
        if (!src) humanPausedUntil = Date.now() + PAUSE_MS;
        // No começo, a resposta inteira vai pela voz do navegador; no meio, para sem trocar de voz.
        if (i === 0) { browserVoice(text, opts); return; }
        return opts.onEnd?.();
      }
    }
    if (gen === generation) opts.onEnd?.();
  })();
  return true;
}
