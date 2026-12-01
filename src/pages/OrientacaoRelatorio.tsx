import React, { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import ReactMarkdown from "react-markdown";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Printer, ArrowLeft, ArrowRight, ShieldCheck, FileText, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { canDownloadOtReport } from "../../supabase/functions/_shared/ot-stream";
import { reportAttendanceCode } from "../../supabase/functions/_shared/orientation-code";
import { TECH_SUPERVISOR } from "@/lib/edilson-on";
import { SERVICES } from "@/lib/pricing";
import { OrientationRating, type OrientationRatingValue } from "@/components/OrientationRating";
import BrisaPhoto from "@/assets/brisa-enfermeira.webp";

/** Data da troca da identidade pública (supervisão técnica da Dra. Suelen). */
const IDENTITY_CHANGE_AT = new Date("2026-11-25T00:00:00-03:00");

interface ReportData {
  id: string;
  session_id: string;
  user_id: string;
  content_md: string;
  status: string;
  approved_at: string | null;
  verification_code: string | null;
  created_at: string;
  educational_released_at?: string | null;
  content_hash?: string | null;
}

/** Carrega a foto da Enfª Brisa como JPEG (data URL) para o PDF; null se falhar. */
function loadBrisaForPdf(): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 120;
        canvas.height = 160;
        const ctx = canvas.getContext("2d");
        if (!ctx) return resolve(null);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, 120, 160);
        ctx.drawImage(img, 0, 0, 120, 160);
        resolve(canvas.toDataURL("image/jpeg", 0.85));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = BrisaPhoto;
  });
}

export default function OrientacaoRelatorio() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [report, setReport] = useState<ReportData | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [patientName, setPatientName] = useState<string>("");
  const [needsRating, setNeedsRating] = useState(false);
  const [rating, setRating] = useState<OrientationRatingValue | null>(null);
  const [ratingComment, setRatingComment] = useState("");
  const [ratingBusy, setRatingBusy] = useState(false);
  const [ratingError, setRatingError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    (async () => {
      setLoading(true);
      try {
        const { data, error } = await supabase
          .from("ot_reports")
          .select("*")
          .eq("id", id)
          .maybeSingle();

        if (error) throw error;
        if (!data) {
          toast.error("Relatório não encontrado ou ainda em revisão.");
          return;
        }

        if (data.status !== "approved") {
          toast.info("Relatório educativo gerado por IA, disponível para baixar. Revisão médica pendente.");
        }

        setReport(data as ReportData);
        // Nome do paciente vem do cadastro (para o cabeçalho e o PDF).
        const { data: prof } = await supabase
          .from("profiles")
          .select("full_name")
          .eq("id", data.user_id)
          .maybeSingle();
        if (prof?.full_name) setPatientName(prof.full_name);

        // Avaliação antes do PDF: só quando a sessão está encerrada e ainda sem nota.
        // Qualquer falha aqui não pede avaliação (nunca bloqueia o download).
        try {
          const { data: st, error: stError } = await supabase.functions.invoke("ot-edilson-web", {
            body: { action: "status", sessionId: data.session_id },
          });
          if (!stError && st?.state === "completed" && st?.rating === null && !st?.ratingSkipped) setNeedsRating(true);
        } catch { /* sem avaliação */ }
      } catch (e: any) {
        console.error("Erro ao buscar relatório", e);
        toast.error("Não foi possível carregar o relatório.");
      } finally {
        setLoading(false);
      }
    })();
  }, [id]);

  const submitRating = async (value: OrientationRatingValue | null) => {
    if (!report) return;
    setRatingBusy(true);
    setRatingError(null);
    try {
      const body = value
        ? { action: "submit_rating", sessionId: report.session_id, rating: value, comment: ratingComment.trim() || undefined }
        : { action: "skip_rating", sessionId: report.session_id };
      const { data, error } = await supabase.functions.invoke("ot-edilson-web", { body });
      if (error || data?.error) throw error || new Error(String(data.error));
      setNeedsRating(false);
      if (value) toast.success("Obrigado pela avaliação!");
    } catch {
      setRatingError("Não foi possível registrar agora. Você pode tentar de novo ou pular.");
    } finally {
      setRatingBusy(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  // Código curto do atendimento: usa o código de verificação quando existe;
  // caso contrário deriva do identificador do relatório (determinístico).
  const attendanceCode = report
    ? reportAttendanceCode(report)
    : "";

  const downloadPdf = async () => {
    if (!report || !canDownloadOtReport(report.status, !!report.educational_released_at)) return;
    setDownloading(true);
    try {
      const { jsPDF } = await import("jspdf");
      const pdf = new jsPDF();
      const approved = report.status === "approved";
      const foto = await loadBrisaForPdf();
      if (foto) pdf.addImage(foto, "JPEG", 18, 12, 15, 20);
      const headerX = foto ? 37 : 18;
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(13);
      pdf.text("Planta y Raiz — Relatório de Orientação Técnica", headerX, 18);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(10);
      pdf.text("Enfª Brisa · assistente virtual · orientação educativa", headerX, 24);
      pdf.text(approved ? "Status: revisado e aprovado" : "Status: em revisão médica", headerX, 30);
      pdf.setFontSize(11);
      const emitidoEm = new Date(report.created_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
      const text = [
        `Código do atendimento: ${attendanceCode}`,
        patientName ? `Paciente: ${patientName}` : null,
        `Emitido em: ${emitidoEm}`,
        approved ? `Revisado pelo Dr. Edilson em: ${report.approved_at || ""}` : null,
        report.content_md.replace(/[#*_`]/g, ""),
        approved ? null : "Nota: orientação educativa gerada por assistente de IA. Revisão médica pendente. Não há aprovação ou assinatura médica nesta versão.",
        `Identificador: ${report.id}`,
        `Hash SHA-256 de integridade (não é assinatura digital): ${report.content_hash || "não disponível nesta versão"}`,
        "Conteúdo educativo. Não é receita nem substitui consulta médica.",
      ].filter(Boolean).join("\n\n");
      const lines: string[] = pdf.splitTextToSize(text, 174);
      let y = 42;
      for (const line of lines) {
        if (y > 275) { pdf.addPage(); y = 20; }
        pdf.text(line, 18, y);
        y += 6;
      }
      pdf.save(`orientacao-${attendanceCode}.pdf`);
    } catch {
      toast.error("Não foi possível baixar o PDF. Tente novamente ou use Imprimir.");
    } finally { setDownloading(false); }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted/20">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
          <p className="text-sm font-semibold text-muted-foreground">Carregando relatório técnico...</p>
        </div>
      </div>
    );
  }

  if (!report) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-muted/20">
        <Card className="max-w-md w-full text-center p-6 space-y-4">
          <FileText className="w-12 h-12 text-muted-foreground mx-auto" />
          <h2 className="text-xl font-bold">Relatório não disponível</h2>
          <p className="text-sm text-muted-foreground">
            O documento solicitado não foi localizado ou ainda aguarda revisão e aprovação médica.
          </p>
          <Button onClick={() => navigate("/orientacao-tecnica")} className="w-full">
            Voltar para Orientação Técnica
          </Button>
        </Card>
      </div>
    );
  }

  const isApproved = report.status === "approved";
  const canDownload = canDownloadOtReport(report.status, !!report.educational_released_at);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 py-4 sm:py-8 px-3 sm:px-6 lg:px-8">
      {/* Botões de Ação na Tela (Ocultos na impressão) */}
      <div className="max-w-3xl mx-auto mb-6 flex flex-wrap gap-2 items-center justify-between print:hidden">
        <Button variant="ghost" onClick={() => navigate("/orientacao-tecnica")} className="gap-2">
          <ArrowLeft size={16} /> Voltar à Sala
        </Button>
        {canDownload && !needsRating && (
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void downloadPdf()} disabled={downloading} className="gap-2"><FileText size={16} />{downloading ? "Preparando PDF…" : "Baixar PDF"}</Button>
            <Button variant="outline" onClick={handlePrint} className="gap-2"><Printer size={16} /> Imprimir</Button>
          </div>
        )}
      </div>

      {/* Avaliação antes do PDF (com opção Pular; nunca bloqueia) */}
      {canDownload && needsRating && (
        <Card className="max-w-3xl mx-auto mb-4 print:hidden">
          <CardContent className="p-4 sm:p-6">
            <p className="text-sm font-semibold text-slate-700 text-center">Antes de baixar seu PDF:</p>
            <OrientationRating
              value={rating}
              comment={ratingComment}
              busy={ratingBusy}
              error={ratingError}
              onChange={setRating}
              onComment={setRatingComment}
              onSubmit={(v) => void submitRating(v)}
            />
          </CardContent>
        </Card>
      )}

      {/* Folha do Relatório */}
      <div className="max-w-3xl mx-auto bg-white border border-slate-200 rounded-2xl shadow-sm p-5 sm:p-8 md:p-12 print:border-none print:shadow-none print:p-0">
        {/* Cabeçalho Oficial */}
        <div className="border-b border-slate-200 pb-6 mb-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <span className="text-xs font-black uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
                Planta y Raíz · Telemedicina Integrativa
              </span>
              <div className="flex items-center gap-3 mt-2">
                <img src={BrisaPhoto} alt="Enfª Brisa, assistente virtual" className="w-12 h-12 rounded-full object-cover object-top border border-emerald-200 shrink-0" />
                <h1 className="text-xl sm:text-2xl font-black text-slate-900">Enfª Brisa</h1>
              </div>
              {/* Relatórios emitidos antes de 25/11/2026 mantêm o cabeçalho com que foram emitidos. */}
              {new Date(report.created_at) < IDENTITY_CHANGE_AT ? (
                <>
                  <p className="text-xs text-slate-600 font-medium">Assistente virtual supervisionada pelo Dr. Edilson Bezerra · Orientação educativa, não é consulta médica</p>
                  <p className="text-xs text-slate-500">
                    Supervisor: Dr. Edilson Bezerra · registro médico nº 10963 (Bolívia) · atendimento presencial: Edifício Ecodent, 1º Anillo, 13º andar, sala 15 · Santa Cruz de la Sierra
                  </p>
                </>
              ) : (
                <>
                  <p className="text-xs text-slate-600 font-medium">Assistente virtual · Orientação educativa, não é consulta médica</p>
                  <p className="text-xs text-slate-500">Supervisão técnica: {TECH_SUPERVISOR}</p>
                </>
              )}
            </div>
            <div className="text-right shrink-0">
              <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${
                isApproved ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
              }`}>
                <ShieldCheck size={14} />
                {isApproved ? "Aprovado pelo Dr. Edilson" : "Em Revisão"}
              </span>
              <p className="text-[10px] text-slate-400 font-mono mt-1">Cód: {attendanceCode}</p>
              {patientName && (
                <p className="text-[10px] text-slate-500 mt-0.5">Paciente: {patientName}</p>
              )}
            </div>
          </div>
        </div>

        {/* Conteúdo do Relatório em Markdown */}
        <div className="prose prose-slate max-w-none prose-headings:font-bold prose-h1:text-xl prose-h2:text-lg prose-p:text-sm prose-p:leading-relaxed prose-li:text-sm">
          <ReactMarkdown>{report.content_md}</ReactMarkdown>
        </div>

        {/* Encaminhamento Clínico para Médicos Prescritores */}
        <div className="mt-8 p-4 sm:p-6 rounded-2xl bg-gradient-to-r from-emerald-900 to-teal-950 text-white flex flex-col sm:flex-row items-center justify-between gap-4 print:hidden shadow-lg">
          <div className="space-y-1 text-center sm:text-left">
            <h3 className="font-bold text-base text-emerald-300">Próximo passo</h3>
            <p className="text-xs text-slate-200">
              Leve este relatório para sua consulta médica presencial ou telemedicina.
            </p>
          </div>
          <Button
            onClick={() => navigate("/profissionais")}
            className="w-full sm:w-auto h-auto py-3 shrink-0 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black shadow-md"
          >
            <span className="whitespace-normal">
              Consultar Médico Prescritor (Chat R$ {SERVICES.consulta_chat.price} · Vídeo R$ {SERVICES.consulta_video.price})
            </span>
            <ArrowRight size={16} className="ml-1.5 shrink-0" />
          </Button>
        </div>

        {/* Rodapé e Aviso Legal Obrigatório */}
        <div className="mt-12 pt-6 border-t border-slate-200 text-xs text-slate-500 space-y-3">
          {!isApproved && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] leading-relaxed flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <strong>Relatório educativo gerado por IA:</strong> revisão médica pendente. Esta versão não representa aprovação, prescrição ou assinatura médica.{" "}
                {new Date(report.created_at) < IDENTITY_CHANGE_AT
                  ? "Supervisão: Dr. Edilson Bezerra, registro médico nº 10963 (Bolívia), Santa Cruz de la Sierra."
                  : `Supervisão técnica: ${TECH_SUPERVISOR}.`}{" "}
                Esta orientação é apenas o início do cuidado; o tratamento começa na consulta com médico habilitado.
              </div>
            </div>
          )}
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-[11px] leading-relaxed text-slate-600">
            ⚖️ <strong>Aviso Legal & Regulatório:</strong> Este relatório é fruto de orientação técnica educativa e acolhimento em saúde individualizado. <strong>Não é receita médica, não prescreve substâncias nem medicamentos, não estabelece dosagens e não substitui consulta médica formal.</strong> Para prescrição ou indicação de medicamentos, consulte um dos médicos prescritores habilitados em nossa vitrine: <span className="font-semibold text-emerald-700">plantayraiz.com.br/profissionais</span>.
          </div>
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-[10px] text-slate-400">
            <span>Emitido em: {new Date(report.created_at).toLocaleDateString("pt-BR")}</span>
            {report.approved_at && (
              <span>Revisado e Aprovado pelo Dr. Edilson em: {new Date(report.approved_at).toLocaleString("pt-BR")}</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
