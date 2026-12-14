import { useState } from "react";
import { Download, FileSignature, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { ClinicPartnershipContract } from "@/data/partner-clinics";
import { useB2bContract } from "@/lib/b2b-contract";

interface Props {
  clinicName: string;
  clinicSlug: string;
  customContract?: ClinicPartnershipContract | null;
}

async function exportContractPdf(clinicName: string, clinicSlug: string, contract: {
  title: string;
  preamble: string[];
  clauses: { heading: string; paragraphs: string[] }[];
}) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 18;
  const maxW = pageW - marginX * 2;
  let y = 20;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageH - 22) {
      doc.addPage();
      y = 20;
    }
  };

  // Cabeçalho institucional
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(15, 118, 110);
  doc.text("PLANTA Y RAÍZ — REDE PRESENCIAL PARCEIRA", marginX, y);
  y += 6;

  // Título principal
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  const titleLines = doc.splitTextToSize(contract.title, maxW) as string[];
  doc.text(titleLines, marginX, y);
  y += titleLines.length * 6 + 3;

  doc.setDrawColor(16, 185, 129);
  doc.setLineWidth(0.5);
  doc.line(marginX, y, pageW - marginX, y);
  y += 7;

  // Preâmbulo e qualificação das partes
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(30, 41, 59);
  for (const para of contract.preamble) {
    const lines = doc.splitTextToSize(para, maxW) as string[];
    ensureSpace(lines.length * 5 + 3);
    doc.text(lines, marginX, y);
    y += lines.length * 5 + 3;
  }

  // Cláusulas
  for (const clause of contract.clauses) {
    ensureSpace(16);
    y += 2;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    const headLines = doc.splitTextToSize(clause.heading, maxW) as string[];
    doc.text(headLines, marginX, y);
    y += headLines.length * 5.5 + 2;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(30, 41, 59);
    for (const para of clause.paragraphs) {
      const lines = doc.splitTextToSize(para, maxW) as string[];
      ensureSpace(lines.length * 5 + 3);
      doc.text(lines, marginX, y);
      y += lines.length * 5 + 2.8;
    }
  }

  // Bloco de assinaturas
  ensureSpace(34);
  y += 8;
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.3);
  const colW = (maxW - 14) / 2;
  doc.line(marginX, y + 12, marginX + colW, y + 12);
  doc.line(marginX + colW + 14, y + 12, pageW - marginX, y + 12);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text("CLÍNICA PARCEIRA", marginX, y + 17);
  doc.text("PLATAFORMA / OPERADORA", marginX + colW + 14, y + 17);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(doc.splitTextToSize(clinicName, colW) as string[], marginX, y + 21);
  doc.text("30.740.319 EDILSON BEZERRA DA SILVA", marginX + colW + 14, y + 21);
  doc.text("CNPJ 30.740.319/0001-14", marginX + colW + 14, y + 25);

  // Rodapé com numeração de páginas
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Planta y Raíz · Documento de consulta da unidade ${clinicName} · Página ${p} de ${totalPages}`,
      marginX,
      pageH - 10,
    );
  }

  doc.save(`contrato-parceria-${clinicSlug}.pdf`);
}

/** Botão e janela para consultar o contrato operacional da clínica e baixar em PDF a um clique. */
export function ClinicContractModal({ clinicName, clinicSlug, customContract }: Props) {
  const [open, setOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const fallbackB2b = useB2bContract("clinica", open && !customContract);

  const resolvedContract = customContract ?? (fallbackB2b.data?.contract
    ? {
        title: fallbackB2b.data.contract.title,
        preamble: [`Versão ${fallbackB2b.data.contract.version} — Contrato B2B padrão da Rede Presencial Planta y Raíz.`],
        clauses: [{ heading: "Termos do Contrato", paragraphs: fallbackB2b.data.contract.body.split(/\n{2,}/).map((s) => s.trim()).filter(Boolean) }],
      }
    : null);

  const handleDownload = async () => {
    if (!resolvedContract || downloading) return;
    setDownloading(true);
    try {
      await exportContractPdf(clinicName, clinicSlug, resolvedContract);
      toast.success("PDF do contrato baixado.");
    } catch {
      toast.error("Não foi possível gerar o PDF agora.");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" className="h-12 gap-2 border-emerald-600/40 text-emerald-900 hover:bg-emerald-50">
          <FileSignature size={16} /> Contrato da parceria
        </Button>
      </DialogTrigger>
      <DialogContent className="flex max-h-[90vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
        <DialogHeader className="border-b border-border bg-muted/40 px-6 py-4">
          <div className="flex flex-wrap items-start justify-between gap-3 pr-6">
            <div className="space-y-1">
              <DialogTitle className="flex items-center gap-2 text-base font-black text-foreground sm:text-lg">
                <FileSignature size={18} className="shrink-0 text-emerald-700" />
                Contrato da Parceria Operacional
              </DialogTitle>
              <DialogDescription className="text-xs sm:text-sm">
                Disponível para consulta permanente da gestão da {clinicName} e download em PDF.
              </DialogDescription>
            </div>
            {resolvedContract && (
              <Button
                type="button"
                size="sm"
                disabled={downloading}
                onClick={() => void handleDownload()}
                className="gap-1.5 bg-emerald-700 font-bold text-white hover:bg-emerald-800"
              >
                {downloading ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
                Baixar PDF
              </Button>
            )}
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-5 text-sm leading-relaxed text-foreground">
          {!resolvedContract ? (
            <p className="py-8 text-center text-muted-foreground">
              {fallbackB2b.isPending ? "Carregando contrato..." : "Contrato não encontrado para esta unidade."}
            </p>
          ) : (
            <article className="space-y-5">
              <h2 className="text-base font-black tracking-tight text-foreground sm:text-lg">
                {resolvedContract.title}
              </h2>

              <div className="space-y-2.5 text-muted-foreground">
                {resolvedContract.preamble.map((p, idx) => (
                  <p key={idx} className={idx === 1 || idx === 2 ? "rounded-xl border border-border bg-muted/30 p-3 text-foreground" : ""}>
                    {p}
                  </p>
                ))}
              </div>

              <div className="space-y-5 pt-1">
                {resolvedContract.clauses.map((clause) => (
                  <section key={clause.heading} className="space-y-2">
                    <h3 className="text-sm font-extrabold text-emerald-900 sm:text-base">
                      {clause.heading}
                    </h3>
                    <div className="space-y-2 text-foreground/90">
                      {clause.paragraphs.map((p, i) => (
                        <p key={i}>{p}</p>
                      ))}
                    </div>
                  </section>
                ))}
              </div>

              <div className="grid gap-4 border-t border-border pt-5 text-xs text-muted-foreground sm:grid-cols-2">
                <div className="rounded-xl border border-border bg-muted/20 p-3">
                  <p className="font-bold text-foreground">CLÍNICA PARCEIRA</p>
                  <p className="mt-1">{clinicName}</p>
                </div>
                <div className="rounded-xl border border-border bg-muted/20 p-3">
                  <p className="font-bold text-foreground">PLATAFORMA / OPERADORA</p>
                  <p className="mt-1">30.740.319 EDILSON BEZERRA DA SILVA</p>
                  <p>CNPJ 30.740.319/0001-14</p>
                </div>
              </div>
            </article>
          )}
        </div>

        {resolvedContract && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/30 px-6 py-3">
            <span className="text-xs text-muted-foreground">
              Foro: Barueri / SP · Consulta permanente no painel da unidade
            </span>
            <Button
              type="button"
              disabled={downloading}
              onClick={() => void handleDownload()}
              className="gap-2 bg-emerald-700 font-bold text-white hover:bg-emerald-800"
            >
              {downloading ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
              Baixar contrato em PDF
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
