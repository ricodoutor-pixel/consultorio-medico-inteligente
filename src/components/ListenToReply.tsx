import { useEffect, useState } from "react";
import { Square, Volume2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { primeHumanVoice, speakHuman, stopHumanVoice } from "@/lib/brisa-human-voice";

/** Chave "Ouvir resposta" do /admin, lida uma vez por visita (padrão ligado se não der para ler). */
let webListen: Promise<boolean> | null = null;
function webListenEnabled(): Promise<boolean> {
  webListen ??= supabase.functions
    .invoke("brisa-voice-chat", { body: { voiceStatus: true } })
    .then(({ data, error }) => (error ? true : data?.web !== false))
    .catch(() => true);
  return webListen;
}

let playingId = "";
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

/**
 * Botão "Ouvir resposta": lê a mensagem com a voz neural da agente (Brisa = Aoede, Clara = Leda);
 * sem a voz neural, usa a voz do navegador. Só um áudio toca por vez.
 */
export function ListenToReply({ id, text, agent = "brisa" }: { id: string; text: string; agent?: string }) {
  const [enabled, setEnabled] = useState(false);
  const [, force] = useState(0);
  useEffect(() => {
    let alive = true;
    void webListenEnabled().then((on) => alive && setEnabled(on));
    const fn = () => force((n) => n + 1);
    listeners.add(fn);
    return () => { alive = false; listeners.delete(fn); };
  }, []);
  if (!enabled || !text.trim()) return null;
  const playing = playingId === id;
  const toggle = () => {
    if (playing) {
      stopHumanVoice();
      playingId = "";
      return notify();
    }
    primeHumanVoice();
    playingId = id;
    notify();
    const done = () => { if (playingId === id) { playingId = ""; notify(); } };
    if (!speakHuman(text, { agent, onEnd: done, onError: done })) done();
  };
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={playing ? "Parar áudio" : "Ouvir resposta"}
      className="mt-1 inline-flex min-h-[32px] items-center gap-1 rounded-full px-2 text-[11px] font-semibold text-primary hover:bg-primary/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
    >
      {playing ? <Square size={12} /> : <Volume2 size={13} />}
      {playing ? "Parar" : "Ouvir resposta"}
    </button>
  );
}
