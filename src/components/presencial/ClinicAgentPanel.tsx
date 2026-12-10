import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { functionErrorMessage } from "@/lib/function-error";

const db = supabase as any;
const STATUS: Record<string, string> = { connected: "Conectado", qr_pending: "Aguardando leitura do QR Code", disconnected: "Desconectado", error: "Com erro" };
const when = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export interface ClinicAgent {
  agent_name: string; agent_whatsapp_phone: string | null; connection_status: string; daily_report_phone: string | null;
  daily_report_hour: number; system_instructions: string | null; is_active: boolean;
}

export function useClinicAgent(clinicId: string) {
  return useQuery({
    queryKey: ["clinic-agent", clinicId],
    queryFn: async () => {
      const { data, error } = await db.from("clinic_ai_agents")
        .select("agent_name, agent_whatsapp_phone, connection_status, daily_report_phone, daily_report_hour, system_instructions, is_active")
        .eq("clinic_id", clinicId).maybeSingle();
      if (error) throw error;
      return (data ?? { agent_name: "Assistente", agent_whatsapp_phone: null, connection_status: "disconnected", daily_report_phone: null, daily_report_hour: 19, system_instructions: null, is_active: true }) as ClinicAgent;
    },
  });
}

export function ClinicAgentPanel({ clinicId }: { clinicId: string }) {
  const q = useClinicAgent(clinicId);
  if (q.isPending) return <p className="text-muted-foreground">Carregando</p>;
  if (q.isError) return <p role="alert" className="text-destructive">Não foi possível abrir o assistente. Tente de novo em instantes.</p>;
  return <Panel clinicId={clinicId} agent={q.data} />;
}

function Panel({ clinicId, agent }: { clinicId: string; agent: ClinicAgent }) {
  const cache = useQueryClient();
  const [phone, setPhone] = useState(agent.agent_whatsapp_phone ?? "");
  const [name, setName] = useState(agent.agent_name);
  const [reportPhone, setReportPhone] = useState(agent.daily_report_phone ?? "");
  const [hour, setHour] = useState(agent.daily_report_hour);
  const [rules, setRules] = useState(agent.system_instructions ?? "");
  const [active, setActive] = useState(agent.is_active);
  const [status, setStatus] = useState(agent.connection_status);
  const [qr, setQr] = useState("");
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState("");

  const call = async (action: string, extra: Record<string, unknown> = {}) => {
    const { data, error } = await supabase.functions.invoke("brisa-whatsapp-qr", { body: { action, clinic_id: clinicId, ...extra } });
    if (error || !data?.ok) throw new Error(await functionErrorMessage(error, "Não foi possível agora. Tente de novo."));
    return data;
  };
  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try { await fn(); } catch (e) { toast.error((e as Error).message); } finally { setBusy(""); }
  };

  // Enquanto o QR Code está na tela, confere se o celular já leu.
  useEffect(() => {
    if (!qr) return;
    const t = setInterval(() => {
      void call("clinic_status").then((d) => {
        if (d.connection_status !== "connected") return;
        setStatus("connected"); setQr(""); toast.success("WhatsApp da clínica conectado.");
      }).catch(() => undefined);
    }, 5000);
    return () => clearInterval(t);
  }, [qr]); // eslint-disable-line react-hooks/exhaustive-deps

  const logs = useQuery({
    queryKey: ["clinic-agent-logs", clinicId],
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await db.from("clinic_agent_logs").select("id, event_type, summary, created_at").eq("clinic_id", clinicId).order("created_at", { ascending: false }).limit(15);
      if (error) throw error;
      return data as { id: string; event_type: string; summary: string; created_at: string }[];
    },
  });

  const activate = () => run("activate", async () => {
    const d = await call("provision_number", { agent_whatsapp_phone: phone });
    setStatus(d.connection_status); setQr(d.qr_data_url ?? "");
  });
  const disconnect = () => run("disconnect", async () => {
    const d = await call("disconnect_number"); setStatus(d.connection_status); setQr("");
  });
  const save = () => run("save", async () => {
    const { error } = await db.rpc("clinic_save_agent", { _clinic: clinicId, _name: name, _report_phone: reportPhone, _report_hour: hour, _instructions: rules, _active: active });
    if (error) throw new Error(error.message?.includes("invalid_name") ? "Escolha outro nome. O assistente não pode se chamar doutor, médico ou enfermeiro." : error.message?.includes("invalid_phone") ? "Confira o telefone dos relatórios." : "Não foi possível salvar.");
    toast.success("Assistente atualizado.");
    void cache.invalidateQueries({ queryKey: ["clinic-agent", clinicId] });
  });
  const report = () => run("report", async () => {
    const d = await call("send_daily_report");
    setPreview(d.preview);
    if (d.sent) toast.success("Relatório enviado.");
  });

  return (
    <div className="space-y-10">
      <section className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-xl font-black text-foreground">WhatsApp onde o assistente atende</h2>
          <Badge variant={status === "connected" ? "default" : "outline"}>{STATUS[status] ?? status}</Badge>
        </div>
        <form className="flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={(e) => { e.preventDefault(); void activate(); }}>
          <div className="flex-1 space-y-1.5"><Label htmlFor="agent-phone">WhatsApp da clínica, com DDD</Label><Input id="agent-phone" type="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} className="text-base" /></div>
          <Button type="submit" disabled={Boolean(busy)} className="gap-2 font-bold">{busy === "activate" ? <Loader2 size={18} className="animate-spin" /> : <Smartphone size={18} />} Ativar assistente</Button>
          {status === "connected" && <Button type="button" variant="outline" disabled={Boolean(busy)} onClick={() => void disconnect()}>Desconectar</Button>}
        </form>
        {qr && (
          <div className="flex flex-col items-start gap-5 rounded-2xl bg-muted p-5 sm:flex-row sm:items-center">
            <img src={qr} alt="QR Code para conectar o WhatsApp" className="h-60 w-60 rounded-xl bg-white p-2" />
            <p className="max-w-sm text-foreground">No celular da clínica, abra o WhatsApp, toque em Aparelhos conectados, depois em Conectar aparelho, e aponte para este código.</p>
          </div>
        )}
        <p className="text-sm text-muted-foreground">Quando a equipe responde pelo celular, o assistente fica em silêncio com aquela pessoa por 24 horas.</p>
      </section>

      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <h2 className="text-xl font-black text-foreground">Nome e relatório</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5"><Label htmlFor="agent-name">Nome do assistente</Label><Input id="agent-name" required minLength={2} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} className="text-base" /></div>
          <div className="space-y-1.5"><Label htmlFor="agent-report">Telefone que recebe relatórios</Label><Input id="agent-report" type="tel" value={reportPhone} onChange={(e) => setReportPhone(e.target.value)} className="text-base" /></div>
          <div className="space-y-1.5"><Label htmlFor="agent-hour">Horário do relatório</Label>
            <select id="agent-hour" value={hour} onChange={(e) => setHour(Number(e.target.value))} className="h-11 w-full rounded-md border border-input bg-background px-3 text-foreground">
              {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{h}:00</option>)}
            </select>
          </div>
        </div>
        <div className="space-y-1.5"><Label htmlFor="agent-rules">Orientações para o assistente</Label><Textarea id="agent-rules" maxLength={1500} rows={4} value={rules} onChange={(e) => setRules(e.target.value)} placeholder="Ex.: chegar 15 minutos antes, estacionamento ao lado, preparo de exames" className="text-base" /></div>
        <label className="flex items-center gap-3 text-foreground"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="h-5 w-5 appearance-auto accent-primary" /> Assistente respondendo pacientes</label>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={Boolean(busy)} className="font-bold">{busy === "save" ? <Loader2 size={18} className="animate-spin" /> : "Salvar"}</Button>
          <Button type="button" variant="outline" disabled={Boolean(busy)} onClick={() => void report()}>{busy === "report" ? <Loader2 size={18} className="animate-spin" /> : "Enviar relatório agora"}</Button>
        </div>
        {preview && <pre className="whitespace-pre-wrap rounded-2xl bg-muted p-5 font-sans text-foreground">{preview}</pre>}
      </form>

      <section className="space-y-3">
        <h2 className="text-xl font-black text-foreground">Últimos eventos</h2>
        {logs.isError ? <p className="text-muted-foreground">Não foi possível ler os eventos.</p> : !logs.data?.length ? <p className="text-muted-foreground">{logs.isPending ? "Carregando" : "Nada por aqui ainda."}</p> : (
          <ul className="divide-y divide-border border-y border-border">
            {logs.data.map((l) => <li key={l.id} className="flex justify-between gap-4 py-3"><span className="text-foreground">{l.summary}</span><span className="shrink-0 tabular-nums text-muted-foreground">{when(l.created_at)}</span></li>)}
          </ul>
        )}
      </section>
    </div>
  );
}
