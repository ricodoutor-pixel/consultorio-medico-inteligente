import React, { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/hooks/use-toast";
import { CheckCircle2, Clock, Loader2, ShieldCheck, UploadCloud } from "lucide-react";
import { computePharmacyCompletion } from "@/lib/pharmacy-onboarding";
import type { LojistaProfile } from "@/hooks/useLojista";
import { UFS } from "@/lib/clinic-route";

interface Props {
  profile: LojistaProfile;
  kycDocs: Record<string, string>;
  uploadKycDoc: (kind: string, file: File) => Promise<string>;
  saveStep2Details: (details: {
    farmaceutico_nome: string;
    crf_numero: string;
    crf_uf: string;
    anvisa_afe: string;
  }) => Promise<void>;
}

const STEP2_FILES: Array<{ kind: string; label: string; accept: string; hint: string }> = [
  { kind: "alvara_sanitario", label: "AFE / Alvará sanitário", accept: ".pdf,image/*", hint: "PDF ou foto" },
  { kind: "foto_fachada", label: "Foto da fachada", accept: "image/*", hint: "JPG ou PNG" },
  { kind: "logo_empresa", label: "Logomarca", accept: "image/*", hint: "PNG ou JPG" },
  { kind: "contrato_social_pdf", label: "Contrato social", accept: ".pdf,image/*", hint: "PDF" },
  { kind: "crf_responsavel", label: "Certidão CRF (opcional)", accept: ".pdf,image/*", hint: "PDF ou foto" },
];

export function PharmacyStep2Checklist({ profile, kycDocs, uploadKycDoc, saveStep2Details }: Props) {
  const { toast } = useToast();
  const [farmaceuticoNome, setFarmaceuticoNome] = useState(profile.farmaceutico_nome || "");
  const [crfNumero, setCrfNumero] = useState(profile.crf_numero || "");
  const [crfUf, setCrfUf] = useState(profile.crf_uf || profile.state || "SP");
  const [anvisaAfe, setAnvisaAfe] = useState(profile.anvisa_auth || "");
  const [savingDetails, setSavingDetails] = useState(false);
  const [uploadingKind, setUploadingKind] = useState<string | null>(null);

  useEffect(() => {
    setFarmaceuticoNome(profile.farmaceutico_nome || "");
    setCrfNumero(profile.crf_numero || "");
    setCrfUf(profile.crf_uf || profile.state || "SP");
    setAnvisaAfe(profile.anvisa_auth || "");
  }, [profile.farmaceutico_nome, profile.crf_numero, profile.crf_uf, profile.anvisa_auth, profile.state]);

  const completion = computePharmacyCompletion({
    farmaceuticoNome,
    crfNumero,
    anvisaAfe,
    kycDocs,
  });

  if (profile.is_approved) return null;

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!farmaceuticoNome.trim() || !crfNumero.trim()) {
      toast({
        title: "Informe o farmacêutico responsável e o CRF",
        variant: "destructive",
      });
      return;
    }
    setSavingDetails(true);
    try {
      await saveStep2Details({
        farmaceutico_nome: farmaceuticoNome,
        crf_numero: crfNumero,
        crf_uf: crfUf,
        anvisa_afe: anvisaAfe,
      });
      toast({
        title: "Dados regulatórios salvos",
        description: "Seu progresso da Etapa 2 foi atualizado.",
      });
    } catch (err: any) {
      toast({
        title: "Erro ao salvar dados",
        description: err?.message || "Tente novamente.",
        variant: "destructive",
      });
    } finally {
      setSavingDetails(false);
    }
  };

  const handleUpload = async (kind: string, file: File | undefined) => {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      toast({ title: "Arquivo muito grande", description: "Limite de 10 MB por arquivo.", variant: "destructive" });
      return;
    }
    setUploadingKind(kind);
    try {
      await uploadKycDoc(kind, file);
      toast({
        title: "Documento enviado",
        description: `${file.name} salvo para análise do administrador.`,
      });
    } catch (err: any) {
      toast({
        title: "Erro no envio",
        description: err?.message || "Não foi possível enviar o arquivo.",
        variant: "destructive",
      });
    } finally {
      setUploadingKind(null);
    }
  };

  const missingSummary = completion.missing.map((m) => m.label).join(", ");

  return (
    <Card className="border-amber-500/40 bg-card shadow-md">
      <CardHeader className="pb-3 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <Badge className="bg-amber-500 text-black font-bold text-xs">
                {completion.isComplete ? "Etapa 2 concluída — Aguardando aprovação" : `Etapa 2 de 2 · Cadastro ${completion.percent}%`}
              </Badge>
              <span className="text-xs text-muted-foreground flex items-center gap-1">
                <ShieldCheck size={14} className="text-primary" />
                Sua farmácia só aparece na vitrine após aprovação do administrador
              </span>
            </div>
            <CardTitle className="text-base sm:text-lg font-bold text-foreground">
              {completion.isComplete
                ? "Cadastro 100% completo — Documentação em análise pela equipe"
                : `Cadastro ${completion.percent}% → falta enviar: ${missingSummary}`}
            </CardTitle>
            <CardDescription className="text-xs">
              Envie os dados do farmacêutico responsável (CRF), AFE/Alvará sanitário e os documentos abaixo no seu ritmo.
            </CardDescription>
          </div>
          <span className="text-2xl font-black text-amber-500 shrink-0">{completion.percent}%</span>
        </div>

        <Progress value={completion.percent} className="h-2.5" />
      </CardHeader>

      <CardContent className="space-y-5">
        {/* Dados do Farmacêutico Responsável + CRF + AFE */}
        <form onSubmit={handleSaveDetails} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end rounded-xl border border-border/60 bg-muted/20 p-4">
          <div className="space-y-1 sm:col-span-4">
            <Label htmlFor="step2-rt" className="text-xs">Farmacêutico responsável *</Label>
            <Input
              id="step2-rt"
              placeholder="Nome completo do RT"
              value={farmaceuticoNome}
              onChange={(e) => setFarmaceuticoNome(e.target.value)}
            />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="step2-crf" className="text-xs">Nº CRF *</Label>
            <Input
              id="step2-crf"
              placeholder="Ex.: 49354"
              value={crfNumero}
              onChange={(e) => setCrfNumero(e.target.value)}
            />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="step2-crf-uf" className="text-xs">UF CRF *</Label>
            <select
              id="step2-crf-uf"
              value={crfUf}
              onChange={(e) => setCrfUf(e.target.value)}
              className="h-10 w-full rounded-md border border-input bg-background px-2.5 text-sm text-foreground"
            >
              {UFS.map((u) => (
                <option key={u} value={u}>{u}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1 sm:col-span-4">
            <Label htmlFor="step2-afe" className="text-xs">Nº AFE / Alvará sanitário</Label>
            <Input
              id="step2-afe"
              placeholder="Ex.: AFE 7.12345.6"
              value={anvisaAfe}
              onChange={(e) => setAnvisaAfe(e.target.value)}
            />
          </div>
          <div className="sm:col-span-12 flex justify-end">
            <Button type="submit" size="sm" disabled={savingDetails} className="font-bold rounded-lg gap-2">
              {savingDetails ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              Salvar dados regulatórios
            </Button>
          </div>
        </form>

        {/* Uploads dos documentos */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {STEP2_FILES.map((item) => {
            const uploaded = Boolean(kycDocs[item.kind]);
            const busy = uploadingKind === item.kind;
            return (
              <label
                key={item.kind}
                className={`flex flex-col justify-between gap-2 p-3 rounded-xl border cursor-pointer transition-all ${
                  uploaded
                    ? "border-emerald-500/40 bg-emerald-500/5"
                    : "border-dashed border-border hover:border-primary/50 bg-background"
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-bold text-foreground leading-tight">{item.label}</span>
                    {uploaded ? (
                      <CheckCircle2 size={15} className="text-emerald-500 shrink-0" />
                    ) : (
                      <Clock size={14} className="text-amber-500 shrink-0" />
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {uploaded ? "Enviado · clique para trocar" : `Falta enviar (${item.hint})`}
                  </p>
                </div>

                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
                  {busy ? <Loader2 size={14} className="animate-spin" /> : <UploadCloud size={14} />}
                  <span>{busy ? "Enviando..." : uploaded ? "Substituir" : "Enviar arquivo"}</span>
                </div>

                <input
                  type="file"
                  accept={item.accept}
                  disabled={busy}
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    void handleUpload(item.kind, f);
                    e.target.value = "";
                  }}
                />
              </label>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
