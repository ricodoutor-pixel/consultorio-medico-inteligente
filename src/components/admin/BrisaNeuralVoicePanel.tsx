import { useCallback, useEffect, useState } from "react";
import { Mic, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { speakHuman, primeHumanVoice } from "@/lib/brisa-human-voice";

type Status = {
  neural: boolean;
  credential: "api_key" | "service_account" | null;
  whatsapp: boolean;
  web: boolean;
  status: string;
  lastError: string | null;
  diagnosis?: string;
};

const SAMPLE = {
  brisa: "Olá! Eu sou a Enfermeira Brisa, assistente virtual da Planta y Raiz. Como posso ajudar?",
  clara: "Olá! Eu sou a Clara, assistente virtual da clínica. Como posso ajudar?",
};

/**
 * "Voz da Enfª Brisa" no /admin: estado da voz neural do Google (Chirp 3 HD) e as duas chaves:
 * nota de voz no WhatsApp (boas-vindas e respostas curtas) e botão "Ouvir resposta" no site.
 */
export function BrisaNeuralVoicePanel() {
  const [s, setS] = useState<Status | null>(null);
  const [unreadable, setUnreadable] = useState(false);
  const [saving, setSaving] = useState(false);
  const [test, setTest] = useState("");

  const load = useCallback(async () => {
    const { data, error } = await supabase.functions.invoke("brisa-voice-chat", { body: { voiceStatus: true } });
    if (error || !data?.ok) { setUnreadable(true); return; }
    setUnreadable(false);
    setS(data as Status);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const save = async (patch: { neural_whatsapp_enabled?: boolean; web_listen_enabled?: boolean }) => {
    setSaving(true);
    const { data: auth } = await supabase.auth.getUser();
    const { error } = await supabase
      .from("brisa_audio_config")
      .update({ ...patch, updated_at: new Date().toISOString(), updated_by: auth.user?.id ?? null })
      .eq("id", true);
    setSaving(false);
    if (error) return toast.error("Não foi possível salvar. Tente de novo.");
    toast.success("Salvo. Vale para novas mensagens em até 1 minuto.");
    setS((prev) => prev && {
      ...prev,
      ...(patch.neural_whatsapp_enabled !== undefined ? { whatsapp: patch.neural_whatsapp_enabled } : {}),
      ...(patch.web_listen_enabled !== undefined ? { web: patch.web_listen_enabled } : {}),
    });
  };

  const sample = async (agent: "brisa" | "clara") => {
    primeHumanVoice();
    setTest("Gerando a voz...");
    const { data } = await supabase.functions.invoke("brisa-voice-chat", { body: { speak: SAMPLE[agent], agent } });
    const model = String(data?.model ?? "");
    setTest(
      model.startsWith("pt-BR-Chirp3-HD")
        ? `Voz neural do Google funcionando (${model}).`
        : data?.ok
          ? `Voz humana do Gemini funcionando (voz ${String(data?.voice ?? "")}${model === "cache" ? ", áudio guardado" : ""}). A voz do Google ainda não respondeu.`
          : "Nenhuma voz do servidor respondeu; tocou a voz do navegador.",
    );
    speakHuman(SAMPLE[agent], { agent });
    void load();
  };

  return (
    <Card className="mb-6">
      <CardContent className="p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Mic size={18} className="text-primary" />
          <h3 className="font-bold">Voz da Enfª Brisa</h3>
        </div>
        <p className="text-sm">
          {unreadable ? "—" : !s ? "Carregando..." : s.status}
          {s?.credential === "service_account" && " · credencial: conta de serviço"}
          {s?.credential === "api_key" && " · credencial: chave GOOGLE_TTS_API_KEY"}
        </p>
        {s?.diagnosis && <p className="text-xs text-muted-foreground">Credencial: {s.diagnosis}</p>}
        {s?.lastError && <p className="text-xs text-muted-foreground">Último aviso do Google: {s.lastError}</p>}

        <div className="flex items-center justify-between gap-3">
          <label htmlFor="voz-whatsapp" className="text-sm">
            <b>Áudio no WhatsApp</b><br />
            <span className="text-muted-foreground">Boas-vindas e respostas curtas (até 350 letras, sem assunto clínico) também em nota de voz. Brisa e Clara.</span>
          </label>
          <Switch id="voz-whatsapp" checked={Boolean(s?.whatsapp)} disabled={!s || saving}
            onCheckedChange={(v) => void save({ neural_whatsapp_enabled: v })} />
        </div>
        <div className="flex items-center justify-between gap-3">
          <label htmlFor="voz-site" className="text-sm">
            <b>Botão "Ouvir resposta" no site</b><br />
            <span className="text-muted-foreground">Aparece embaixo das respostas da Enfª Brisa nos chats do site.</span>
          </label>
          <Switch id="voz-site" checked={s?.web !== false} disabled={!s || saving}
            onCheckedChange={(v) => void save({ web_listen_enabled: v })} />
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => void sample("brisa")}><Volume2 size={14} /> Ouvir a Brisa</Button>
          <Button variant="outline" size="sm" onClick={() => void sample("clara")}><Volume2 size={14} /> Ouvir a Clara</Button>
        </div>
        {test && <p className="text-xs text-muted-foreground">{test}</p>}
      </CardContent>
    </Card>
  );
}
