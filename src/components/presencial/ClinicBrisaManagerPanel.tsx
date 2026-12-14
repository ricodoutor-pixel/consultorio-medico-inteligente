import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Copy, FileDown, FileText, HeartPulse, Loader2, Paperclip, Send, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { resolveClinicAgentName } from "@/lib/clinic-agent-name";
import brisaImg from "@/assets/brisa-enfermeira.webp";
import { cn } from "@/lib/utils";

interface ChatMsg {
  role: "user" | "assistant";
  content: string;
  model?: string;
}

const EXAM_TYPES = [
  "Eletrocardiograma (ECG)",
  "Ecocardiograma Transtorácico",
  "Holter 24 horas",
  "MAPA 24 horas",
  "Teste Ergométrico",
  "Ergoespirometria",
  "Outro laudo cardiológico",
];

const QUICK_PROMPTS = [
  "Como reduzir faltas (no-show) nos exames de cardiologia?",
  "Monte um roteiro de confirmação 24h antes do exame",
  "Quais indicadores devo acompanhar toda semana na clínica?",
  "Checklist de qualidade para laudos de ECG e Ecocardiograma",
];

async function downloadReportPdf(clinicName: string, text: string, agentTitle: string) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF();
  doc.setFontSize(11);
  doc.text(doc.splitTextToSize(`${clinicName} — Revisão Técnica (${agentTitle})\n\n${text}`, 170), 20, 22);
  doc.save("laudo-revisado-cardiologia.pdf");
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || "");
      const idx = res.indexOf(",");
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(new Error("Falha ao ler arquivo"));
    reader.readAsDataURL(file);
  });
}

export function ClinicBrisaManagerPanel({ clinicId, clinicName, clinicSlug, agentName }: { clinicId: string; clinicName: string; clinicSlug?: string; agentName?: string | null }) {
  const { fullTitle: agentTitle } = resolveClinicAgentName({ slug: clinicSlug, pageAgentName: agentName });
  const [subMode, setSubMode] = useState<"chat" | "laudo">("laudo");
  // Chat state
  const [chatMsgs, setChatMsgs] = useState<ChatMsg[]>([
    {
      role: "assistant",
      content: `Olá! Sou a ${agentTitle}, assistente virtual de gestão clínica e apoio técnico em cardiologia da ${clinicName}. Posso ajudar na rotina da clínica (agenda, confirmação de pacientes, CRM, protocolos) ou revisar seus rascunhos de laudos cardiológicos.`,
    },
  ]);
  const [chatInput, setChatInput] = useState("");
  const [chatBusy, setChatBusy] = useState(false);

  // Cardiology report review state
  const [examType, setExamType] = useState(EXAM_TYPES[0]);
  const [draftText, setDraftText] = useState("");
  const [attachment, setAttachment] = useState<{ name: string; mimeType: string; base64: string } | null>(null);
  const [reviewResult, setReviewResult] = useState<{ text: string; model?: string } | null>(null);
  const [reviewBusy, setReviewBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const sendChat = async (promptText: string) => {
    const t = promptText.trim();
    if (!t || chatBusy) return;
    setChatInput("");
    const nextHistory = [...chatMsgs, { role: "user" as const, content: t }];
    setChatMsgs(nextHistory);
    setChatBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke("brisa-voice-chat", {
        body: {
          mode: "clinic_manager",
          task: "chat",
          clinicId,
          clinicName,
          message: t,
          history: chatMsgs.slice(-8).map((m) => ({ role: m.role, content: m.content })),
        },
      });
      if (error || !data?.ok || !data?.reply) {
        throw new Error(data?.error || error?.message || "Sem resposta da assistente.");
      }
      setChatMsgs((prev) => [...prev, { role: "assistant", content: String(data.reply), model: data.model }]);
    } catch (err: any) {
      toast.error(err?.message || `Não foi possível falar com a ${agentTitle} agora.`);
    } finally {
      setChatBusy(false);
    }
  };

  const handleFilePick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 6 * 1024 * 1024) {
      toast.error("Arquivo acima de 6 MB. Envie um PDF ou imagem menor.");
      return;
    }
    if (file.type === "text/plain") {
      const txt = await file.text();
      setDraftText((prev) => (prev ? `${prev}\n\n${txt}` : txt));
      toast.success(`Texto de "${file.name}" carregado.`);
      return;
    }
    if (!/^(application\/pdf|image\/(jpeg|png|webp))$/i.test(file.type)) {
      toast.error("Formato aceito: PDF, JPG, PNG, WEBP ou TXT.");
      return;
    }
    try {
      const base64 = await fileToBase64(file);
      setAttachment({ name: file.name, mimeType: file.type, base64 });
      toast.success(`Anexo "${file.name}" pronto para revisão.`);
    } catch {
      toast.error("Não foi possível ler o arquivo.");
    }
  };

  const handleReviewReport = async (e: FormEvent) => {
    e.preventDefault();
    if (!draftText.trim() && !attachment) {
      toast.error("Cole o rascunho do laudo ou anexe um arquivo PDF/imagem.");
      return;
    }
    setReviewBusy(true);
    try {
      const prompt = draftText.trim()
        ? `Revise e corrija o rascunho abaixo de laudo de ${examType}, mantendo exatamente todos os valores numéricos fornecidos:\n\n${draftText.trim()}`
        : `Leia o laudo de ${examType} anexado, faça a revisão redacional e técnica conforme padrão SBC preservando exatamente os valores encontrados, e liste os pontos de atenção para o cardiologista conferir.`;

      const { data, error } = await supabase.functions.invoke("brisa-voice-chat", {
        body: {
          mode: "clinic_manager",
          task: "revisar_laudo",
          clinicId,
          clinicName,
          examType,
          message: prompt,
          attachment: attachment ? { mimeType: attachment.mimeType, base64: attachment.base64, name: attachment.name } : null,
        },
      });
      if (error || !data?.ok || !data?.reply) {
        throw new Error(data?.error || error?.message || "Falha ao revisar laudo.");
      }
      setReviewResult({ text: String(data.reply), model: data.model });
      toast.success(`Revisão concluída pela ${agentTitle}.`);
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível revisar o laudo agora.");
    } finally {
      setReviewBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Cabeçalho da assistente executiva */}
      <Card className="border-primary/25 bg-primary/5">
        <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <img src={brisaImg} alt={agentTitle} className="h-12 w-12 rounded-full border-2 border-primary/30 bg-white object-cover object-top" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-black text-foreground">{agentTitle} — Gestão Clínica & Cardiologia</h2>
                <Badge className="gap-1 bg-primary text-primary-foreground text-[11px]">
                  <Sparkles size={11} /> Gemini Pro
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                Assistente virtual de apoio à gestão da clínica e revisão redacional de laudos cardiológicos (a assinatura e o diagnóstico cabem exclusivamente ao médico cardiologista).
              </p>
            </div>
          </div>
          <div className="flex gap-2 shrink-0">
            <Button size="sm" variant={subMode === "laudo" ? "default" : "outline"} onClick={() => setSubMode("laudo")} className="gap-1.5 font-bold">
              <HeartPulse size={15} /> Revisar Laudo
            </Button>
            <Button size="sm" variant={subMode === "chat" ? "default" : "outline"} onClick={() => setSubMode("chat")} className="gap-1.5 font-bold">
              <FileText size={15} /> Chat de Gestão
            </Button>
          </div>
        </CardContent>
      </Card>

      {subMode === "laudo" ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="border-border">
            <CardHeader>
              <CardTitle className="text-base">Enviar laudo de cardiologia para revisão</CardTitle>
              <CardDescription>
                Cole o texto do rascunho ou anexe PDF/foto (até 6 MB). Nenhum dado é inventado.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleReviewReport} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="cardio-exam-type">Tipo de exame</Label>
                  <select
                    id="cardio-exam-type"
                    value={examType}
                    onChange={(e) => setExamType(e.target.value)}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground"
                  >
                    {EXAM_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="cardio-draft">Rascunho do laudo (texto)</Label>
                  <Textarea
                    id="cardio-draft"
                    rows={8}
                    value={draftText}
                    onChange={(e) => setDraftText(e.target.value)}
                    placeholder="Ex.: Ritmo sinusal, FC 72 bpm, PR 160ms, QRS estreito, sem alterações isquêmicas agudas..."
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <input
                      ref={fileRef}
                      type="file"
                      accept=".pdf,.txt,image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={handleFilePick}
                    />
                    <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => fileRef.current?.click()}>
                      <Paperclip size={14} /> Anexar PDF / Foto
                    </Button>
                    {attachment && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-1 text-xs font-medium text-foreground">
                        {attachment.name}
                        <button type="button" onClick={() => setAttachment(null)} aria-label="Remover anexo">
                          <X size={12} />
                        </button>
                      </span>
                    )}
                  </div>
                  <Button type="submit" disabled={reviewBusy} className="gap-2 font-bold">
                    {reviewBusy ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
                    {reviewBusy ? "Revisando com Gemini Pro..." : "Revisar laudo"}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <Card className="border-border">
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">Resultado da revisão</CardTitle>
                <CardDescription>
                  {reviewResult?.model ? `Revisado por ${reviewResult.model}` : "O laudo revisado e o checklist SBC aparecem aqui."}
                </CardDescription>
              </div>
              {reviewResult && (
                <div className="flex gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-1"
                    onClick={() => void navigator.clipboard.writeText(reviewResult.text).then(() => toast.success("Laudo copiado."))}
                  >
                    <Copy size={13} /> Copiar
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-1"
                    onClick={() => void downloadReportPdf(clinicName, reviewResult.text, agentTitle).catch(() => toast.error("Falha ao gerar PDF."))}
                  >
                    <FileDown size={13} /> PDF
                  </Button>
                </div>
              )}
            </CardHeader>
            <CardContent>
              {reviewBusy ? (
                <div className="flex items-center gap-2 py-12 justify-center text-sm text-muted-foreground">
                  <Loader2 size={18} className="animate-spin text-primary" /> Analisando redação e parâmetros cardiológicos...
                </div>
              ) : reviewResult ? (
                <div className="max-h-[420px] overflow-y-auto whitespace-pre-wrap rounded-xl border border-border bg-muted/20 p-4 text-sm leading-relaxed text-foreground">
                  {reviewResult.text}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-border p-10 text-center text-xs text-muted-foreground">
                  Envie um rascunho de ECG, Ecocardiograma, Holter, MAPA ou Teste Ergométrico ao lado para receber a versão revisada e o checklist de pontos de atenção.
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      ) : (
        <Card className="border-border">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Chat de Gestão Clínica & Apoio Cardiológico</CardTitle>
            <CardDescription>
              Converse diretamente com a Enfª Brisa sobre operação da clínica, agenda, retenção de pacientes e protocolos.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {QUICK_PROMPTS.map((p) => (
                <Button key={p} size="sm" variant="outline" disabled={chatBusy} className="h-auto py-1.5 text-xs" onClick={() => void sendChat(p)}>
                  {p}
                </Button>
              ))}
            </div>

            <div className="max-h-[380px] space-y-3 overflow-y-auto rounded-xl border border-border bg-muted/20 p-4">
              {chatMsgs.map((m, idx) => (
                <div
                  key={idx}
                  className={cn(
                    "max-w-[88%] rounded-2xl px-4 py-2.5 text-sm whitespace-pre-wrap leading-relaxed",
                    m.role === "user"
                      ? "ml-auto bg-primary text-primary-foreground"
                      : "bg-background border border-border text-foreground",
                  )}
                >
                  {m.content}
                  {m.model && (
                    <span className="mt-1.5 block text-[10px] opacity-60">{m.model}</span>
                  )}
                </div>
              ))}
              {chatBusy && (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 size={14} className="animate-spin text-primary" /> Enfª Brisa está pensando...
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                "Quem está agendado para hoje?",
                "Quais agendamentos ainda estão aguardando Pix?",
                "Resumo da semana: agendados, realizados e faltas",
                "Como está o funil do CRM?",
              ].map((q) => (
                <Button key={q} type="button" size="sm" variant="outline" className="h-7 text-[11px]" disabled={chatBusy} onClick={() => void sendChat(q)}>
                  {q}
                </Button>
              ))}
            </div>

            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void sendChat(chatInput);
              }}
            >
              <Input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Pergunte sobre gestão da clínica, protocolos ou cardiologia..."
                disabled={chatBusy}
              />
              <Button type="submit" disabled={chatBusy || !chatInput.trim()} className="gap-1.5 font-bold">
                <Send size={15} /> Enviar
              </Button>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
