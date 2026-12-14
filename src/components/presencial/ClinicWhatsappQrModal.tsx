import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, QrCode, RefreshCw, Smartphone, Unplug } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { functionErrorMessage } from "@/lib/function-error";
import { useClinicAgent } from "./ClinicAgentPanel";

const STATUS_LABEL: Record<string, string> = {
  connected: "Conectado",
  qr_pending: "Aguardando leitura do QR Code",
  disconnected: "Desconectado",
  error: "Erro na conexão",
};

interface Props {
  clinicId: string;
  clinicName: string;
  agentTitle: string;
}

/** Janela rápida no topo do painel da clínica para conectar o WhatsApp via QR Code. */
export function ClinicWhatsappQrModal({ clinicId, clinicName, agentTitle }: Props) {
  const qc = useQueryClient();
  const agentQ = useClinicAgent(clinicId);
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState("");
  const [status, setStatus] = useState("disconnected");
  const [qr, setQr] = useState("");
  const [busy, setBusy] = useState<"" | "qr" | "disconnect">("");

  useEffect(() => {
    if (!agentQ.data) return;
    if (!phone && agentQ.data.agent_whatsapp_phone) setPhone(agentQ.data.agent_whatsapp_phone);
    setStatus(agentQ.data.connection_status || "disconnected");
  }, [agentQ.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const call = async (action: string, extra: Record<string, unknown> = {}) => {
    const { data, error } = await supabase.functions.invoke("brisa-whatsapp-qr", {
      body: { action, clinic_id: clinicId, ...extra },
    });
    if (error || !data?.ok) {
      throw new Error(await functionErrorMessage(error, data?.error || "Não foi possível conectar agora. Tente novamente."));
    }
    return data;
  };

  // Enquanto o QR Code está aberto, verifica a cada 4s se o celular já escaneou.
  useEffect(() => {
    if (!open || !qr) return;
    const t = setInterval(() => {
      void call("clinic_status")
        .then((d) => {
          if (d.connection_status === "connected") {
            setStatus("connected");
            setQr("");
            toast.success(`WhatsApp conectado! ${agentTitle} já está respondendo pela ${clinicName}.`);
            void qc.invalidateQueries({ queryKey: ["clinic-agent", clinicId] });
          }
        })
        .catch(() => undefined);
    }, 4000);
    return () => clearInterval(t);
  }, [open, qr]); // eslint-disable-line react-hooks/exhaustive-deps

  const generateQr = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!phone.replace(/\D/g, "")) {
      toast.error("Informe o número do WhatsApp com DDD.");
      return;
    }
    setBusy("qr");
    try {
      const d = await call("provision_number", { agent_whatsapp_phone: phone });
      setStatus(d.connection_status || "qr_pending");
      setQr(d.qr_data_url || "");
      void qc.invalidateQueries({ queryKey: ["clinic-agent", clinicId] });
      if (d.connection_status === "connected") {
        toast.success(`Este WhatsApp já está conectado com a ${agentTitle}.`);
      }
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy("");
    }
  };

  const disconnect = async () => {
    setBusy("disconnect");
    try {
      const d = await call("disconnect_number");
      setStatus(d.connection_status || "disconnected");
      setQr("");
      toast.success("WhatsApp desconectado.");
      void qc.invalidateQueries({ queryKey: ["clinic-agent", clinicId] });
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy("");
    }
  };

  const connected = status === "connected";

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant={connected ? "outline" : "default"}
          className={connected ? "gap-2 border-emerald-600 text-emerald-800 hover:bg-emerald-50" : "gap-2 bg-emerald-700 font-bold text-white hover:bg-emerald-800"}
        >
          <QrCode size={18} />
          {connected ? `WhatsApp ${agentTitle} conectado` : `Conectar WhatsApp (${agentTitle})`}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg font-black">
            <Smartphone size={20} className="text-emerald-700" />
            Conectar WhatsApp da Clínica — {agentTitle}
          </DialogTitle>
          <DialogDescription>
            Escaneie o QR Code no celular para a <strong>{agentTitle}</strong> atender automaticamente no WhatsApp com todos os valores, detalhes e preparos dos exames da {clinicName}.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-1">
          <div className="flex items-center justify-between rounded-xl border border-border bg-muted/40 px-4 py-2.5">
            <span className="text-sm font-semibold text-foreground">Status atual</span>
            <Badge variant={connected ? "default" : "outline"} className={connected ? "bg-emerald-700 text-white" : ""}>
              {STATUS_LABEL[status] ?? status}
            </Badge>
          </div>

          {connected ? (
            <div className="space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-sm text-emerald-950">
              <p className="flex items-center gap-2 font-bold text-emerald-800">
                <CheckCircle2 size={18} /> {agentTitle} ativa e respondendo no WhatsApp!
              </p>
              <p className="text-emerald-900">
                Envie uma mensagem de outro celular para este número perguntando sobre exames, valores, preparo ou agendamento para testar. Quando um atendente humano responder pelo celular, a agente pausa por 24h naquela conversa.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" disabled={Boolean(busy)} onClick={() => void disconnect()} className="gap-1.5 border-destructive/40 text-destructive hover:bg-destructive/10">
                  {busy === "disconnect" ? <Loader2 size={15} className="animate-spin" /> : <Unplug size={15} />}
                  Desconectar WhatsApp
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={(e) => void generateQr(e)} className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="modal-wa-phone">Número do WhatsApp com DDD (para conectar ou testar)</Label>
                <Input
                  id="modal-wa-phone"
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Ex.: (11) 99999-9999"
                  className="h-11 text-base"
                />
              </div>
              <Button type="submit" disabled={Boolean(busy)} className="h-11 w-full gap-2 bg-emerald-700 font-bold text-white hover:bg-emerald-800">
                {busy === "qr" ? <Loader2 size={18} className="animate-spin" /> : <QrCode size={18} />}
                {busy === "qr" ? "Gerando QR Code..." : qr ? "Gerar novo QR Code" : "Gerar QR Code para escanear"}
              </Button>
            </form>
          )}

          {qr && !connected && (
            <div className="flex flex-col items-center gap-4 rounded-2xl border border-emerald-200 bg-white p-5 text-center shadow-sm">
              <img src={qr} alt="QR Code para conectar o WhatsApp" className="h-64 w-64 rounded-xl border border-border bg-white p-2" />
              <ol className="space-y-1 text-left text-xs text-muted-foreground">
                <li><strong>1.</strong> Abra o <strong>WhatsApp</strong> no celular.</li>
                <li><strong>2.</strong> Toque em <strong>Aparelhos conectados</strong> → <strong>Conectar aparelho</strong>.</li>
                <li><strong>3.</strong> Aponte a câmera para este QR Code. A tela confirmará automaticamente.</li>
              </ol>
              <Button type="button" variant="ghost" size="sm" disabled={Boolean(busy)} onClick={() => void generateQr()} className="gap-1.5 text-xs">
                <RefreshCw size={14} /> Atualizar QR Code
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
