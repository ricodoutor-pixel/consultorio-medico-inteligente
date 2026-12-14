import { useState } from "react";
import { FileText, Loader2, Send, Stethoscope, ClipboardList } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";

type Mode = "apoio_clinico" | "documento" | "resumo_pre_consulta";

const DOCS = [
  { id: "solicitacao_exames", label: "Solicitação de exames" },
  { id: "relatorio", label: "Relatório médico" },
  { id: "encaminhamento", label: "Encaminhamento" },
  { id: "orientacoes", label: "Orientações pós-consulta" },
];

/** Apoio clínico (só médico com CRM aprovado; o servidor confere e acrescenta o aviso de responsabilidade). */
export function ClinicClinicalSupportPanel({ clinicId, clinicName }: { clinicId: string; clinicName: string }) {
  const [mode, setMode] = useState<Mode>("apoio_clinico");
  const [text, setText] = useState("");
  const [code, setCode] = useState("");
  const [doc, setDoc] = useState(DOCS[0].id);
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<string | null>(null);

  const run = async () => {
    if (busy) return;
    if (mode === "apoio_clinico" && !text.trim()) return toast.error("Escreva a sua dúvida.");
    if (mode === "resumo_pre_consulta" && !code.trim()) return toast.error("Informe o código do agendamento.");
    setBusy(true);
    setAnswer(null);
    try {
      const { data, error } = await supabase.functions.invoke("brisa-voice-chat", {
        body: {
          mode: "clinic_manager",
          task: mode,
          clinicId,
          clinicName,
          message: text.trim(),
          bookingCode: code.trim(),
          documentType: doc,
        },
      });
      if (error || !data?.ok || !data?.reply) {
        throw new Error(data?.error || "Apoio clínico indisponível. Ele é exclusivo para médicos com CRM aprovado na plataforma.");
      }
      setAnswer(String(data.reply));
    } catch (e: any) {
      toast.error(e?.message || "Não foi possível gerar a resposta agora.");
    } finally {
      setBusy(false);
    }
  };

  const tab = (id: Mode, label: string, Icon: typeof Stethoscope) => (
    <Button size="sm" variant={mode === id ? "default" : "outline"} className="gap-1.5 font-bold" onClick={() => { setMode(id); setAnswer(null); }}>
      <Icon size={14} /> {label}
    </Button>
  );

  return (
    <div className="space-y-4">
      <Card className="border-primary/25 bg-primary/5">
        <CardContent className="space-y-3 p-4">
          <p className="text-sm font-bold">Apoio clínico ao médico</p>
          <p className="text-xs text-muted-foreground">
            Exclusivo para médicos com CRM aprovado na plataforma. É apoio informativo: diagnóstico, conduta e prescrição são sempre decisão do médico.
          </p>
          <div className="flex flex-wrap gap-2">
            {tab("apoio_clinico", "Dúvida clínica", Stethoscope)}
            {tab("resumo_pre_consulta", "Resumo pré-consulta", ClipboardList)}
            {tab("documento", "Modelos de documentos", FileText)}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {mode === "apoio_clinico" ? "Pergunte sobre protocolos, diretrizes, farmacologia ou interações"
              : mode === "resumo_pre_consulta" ? "Resumo do agendamento antes de atender"
              : "Gerar modelo para preencher e assinar"}
          </CardTitle>
          <CardDescription>
            {mode === "resumo_pre_consulta"
              ? "Use o código do agendamento (aparece na agenda e no comprovante do paciente)."
              : "Não escreva nome, CPF ou telefone do paciente."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {mode === "resumo_pre_consulta" && (
            <Input placeholder="Código do agendamento (ex.: A1B2C3)" value={code} maxLength={20} onChange={(e) => setCode(e.target.value)} />
          )}
          {mode === "documento" && (
            <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={doc} onChange={(e) => setDoc(e.target.value)}>
              {DOCS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
            </select>
          )}
          <Textarea
            rows={4}
            maxLength={6000}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={mode === "apoio_clinico" ? "Ex.: interações relevantes entre varfarina e canabidiol?"
              : mode === "documento" ? "Opcional: contexto do documento (ex.: investigação de dor torácica atípica)"
              : "Opcional: o que você quer destacar no resumo"}
          />
          <Button onClick={run} disabled={busy} className="gap-1.5 font-bold">
            {busy ? <Loader2 className="animate-spin" size={14} /> : <Send size={14} />} Gerar
          </Button>
          {answer && (
            <div className="whitespace-pre-wrap rounded-xl border border-border bg-background p-4 text-sm leading-relaxed">{answer}</div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
