import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Plus, Calculator, CheckCircle2, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { todaySP } from "@/lib/clinic-report";
import { formatBRL } from "@/lib/pricing";

interface Row { code: string; service_name: string; paid_at: string; gross: number; clinic_amount: number | null; situation: string }

interface FinanceEntry {
  id: string;
  kind: "consulta" | "exame";
  service_name: string;
  reference_code: string | null;
  performed_date: string;
  gross_amount: number;
  doctor_pct: number;
  platform_pct: number;
  clinic_pct: number;
  doctor_amount: number;
  platform_amount: number;
  clinic_amount: number;
  status: "agendado" | "pago" | "realizado" | "repassado" | "cancelado";
  notes: string | null;
  created_at: string;
}

interface SplitRule {
  doctor_pct: number;
  clinic_pct: number;
  platform_pct: number;
}

interface ClinicSplitPolicy {
  is_1cor: boolean;
  consulta: SplitRule;
  exame: SplitRule;
}

const ONE_COR_SLUG = "1cor-umcor-barueri-alphaville";

export function defaultSplitPolicy(clinicSlug?: string): ClinicSplitPolicy {
  const is1Cor = clinicSlug === ONE_COR_SLUG;
  if (is1Cor) {
    return {
      is_1cor: true,
      consulta: { doctor_pct: 0, clinic_pct: 40, platform_pct: 60 },
      exame: { doctor_pct: 0, clinic_pct: 95, platform_pct: 5 },
    };
  }
  return {
    is_1cor: false,
    consulta: { doctor_pct: 60, clinic_pct: 20, platform_pct: 20 },
    exame: { doctor_pct: 60, clinic_pct: 20, platform_pct: 20 },
  };
}

const SITUATION: Record<string, string> = {
  aguardando: "Aguarda o atendimento", a_repassar: "A receber", repassado: "Já repassado", na_clinica: "Pago na clínica", acertado: "Pago na clínica, já acertado", devolvido: "Devolvido ao paciente", remarcar: "Remarcar paciente",
};

const ENTRY_STATUS_LABEL: Record<FinanceEntry["status"], string> = {
  agendado: "Agendado",
  pago: "Pago",
  realizado: "Realizado",
  repassado: "Repassado",
  cancelado: "Cancelado",
};

/** Soma a parte da clínica por situação; devoluções e conflitos ficam de fora. */
export function financeTotals(rows: Row[]) {
  const sum = (list: Row[], k: "gross" | "clinic_amount") => list.reduce((s, r) => s + Number(r[k] ?? 0), 0);
  const of = (s: string) => rows.filter((r) => r.situation === s);
  return {
    received: sum(rows.filter((r) => !["devolvido", "remarcar", "na_clinica", "acertado"].includes(r.situation)), "gross"),
    atClinic: sum(rows.filter((r) => ["na_clinica", "acertado"].includes(r.situation)), "gross"),
    waiting: sum(of("aguardando"), "clinic_amount"),
    due: sum(of("a_repassar"), "clinic_amount"),
    paid: sum(of("repassado"), "clinic_amount"),
  };
}

/** Calcula o repasse conforme a política da clínica (1Cor: 60/40 consultas e 5/95 exames; demais: 60/20/20 em tudo). */
export function computeClinicSplit(kind: "consulta" | "exame", gross: number, policy?: ClinicSplitPolicy) {
  const safeGross = Number.isFinite(gross) && gross > 0 ? Math.round(gross * 100) / 100 : 0;
  const activePolicy = policy ?? defaultSplitPolicy();
  const rule = kind === "consulta" ? activePolicy.consulta : activePolicy.exame;
  const doctorPct = Number(rule.doctor_pct ?? 0);
  const clinicPct = Number(rule.clinic_pct ?? 0);
  const platformPct = Number(rule.platform_pct ?? Math.max(0, 100 - doctorPct - clinicPct));
  const doctorAmount = Math.round(safeGross * doctorPct) / 100;
  const clinicAmount = Math.round(safeGross * clinicPct) / 100;
  const platformAmount = Math.round((safeGross - doctorAmount - clinicAmount) * 100) / 100;
  return { gross: safeGross, doctorPct, clinicPct, platformPct, doctorAmount, clinicAmount, platformAmount };
}

const lastDay = (ym: string) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).toISOString().slice(0, 10);

export function ClinicFinance({ clinicId, clinicSlug }: { clinicId: string; clinicSlug?: string }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [month, setMonth] = useState(() => todaySP().slice(0, 7));
  const [modalOpen, setModalOpen] = useState(false);

  // Form state for registration window
  const [kind, setKind] = useState<"consulta" | "exame">("consulta");
  const [serviceName, setServiceName] = useState("");
  const [grossInput, setGrossInput] = useState("");
  const [performedDate, setPerformedDate] = useState(() => todaySP());
  const [status, setStatus] = useState<FinanceEntry["status"]>("realizado");
  const [referenceCode, setReferenceCode] = useState("");
  const [notes, setNotes] = useState("");

  const move = (n: number) => setMonth(new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + n, 1)).toISOString().slice(0, 7));

  const policyQuery = useQuery({
    queryKey: ["clinic-split-policy", clinicId],
    staleTime: 300_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("clinic_split_policy", { _clinic: clinicId });
      if (error || !data) return defaultSplitPolicy(clinicSlug);
      return data as ClinicSplitPolicy;
    },
  });

  const policy = policyQuery.data ?? defaultSplitPolicy(clinicSlug);
  const hasDoctorSplit = policy.consulta.doctor_pct > 0 || policy.exame.doctor_pct > 0;

  const q = useQuery({
    queryKey: ["clinic-finance", clinicId, month],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("clinic_finance", { _clinic: clinicId, _from: `${month}-01`, _to: lastDay(month) });
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });

  const entriesQuery = useQuery({
    queryKey: ["clinic-finance-entries", clinicId, month],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("clinic_finance_entries_list", {
        _clinic: clinicId,
        _from: `${month}-01`,
        _to: lastDay(month),
      });
      if (error) throw error;
      return (Array.isArray(data) ? data : []) as FinanceEntry[];
    },
  });

  const createEntry = useMutation({
    mutationFn: async () => {
      const parsedGross = Number(grossInput.replace(/\./g, "").replace(",", "."));
      if (!serviceName.trim() || serviceName.trim().length < 2) {
        throw new Error("Informe o nome da consulta ou exame.");
      }
      if (!Number.isFinite(parsedGross) || parsedGross <= 0) {
        throw new Error("Informe um valor cobrado maior que zero.");
      }
      const { error } = await (supabase as any).rpc("clinic_finance_entry_create", {
        _clinic: clinicId,
        _kind: kind,
        _service_name: serviceName.trim(),
        _gross_amount: parsedGross,
        _performed_date: performedDate || todaySP(),
        _status: status,
        _reference_code: referenceCode.trim() || null,
        _notes: notes.trim() || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      const r = kind === "consulta" ? policy.consulta : policy.exame;
      const desc = r.doctor_pct > 0
        ? `Registrado com repasse ${r.doctor_pct}% Médico / ${r.platform_pct}% Planta y Raíz / ${r.clinic_pct}% Clínica.`
        : `Registrado com repasse ${r.platform_pct}% Planta y Raíz / ${r.clinic_pct}% Clínica.`;
      toast({ title: "Registro salvo", description: desc });
      setModalOpen(false);
      setServiceName("");
      setGrossInput("");
      setReferenceCode("");
      setNotes("");
      setPerformedDate(todaySP());
      setStatus("realizado");
      qc.invalidateQueries({ queryKey: ["clinic-finance-entries", clinicId] });
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "Não foi possível salvar",
        description: err?.message ?? "Tente novamente em instantes.",
      });
    },
  });

  const updateStatus = useMutation({
    mutationFn: async ({ id, nextStatus }: { id: string; nextStatus: FinanceEntry["status"] }) => {
      const { error } = await (supabase as any).rpc("clinic_finance_entry_set_status", {
        _clinic: clinicId,
        _id: id,
        _status: nextStatus,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["clinic-finance-entries", clinicId, month] });
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "Erro ao atualizar status",
        description: err?.message ?? "Tente novamente.",
      });
    },
  });

  const parsedPreviewGross = Number(grossInput.replace(/\./g, "").replace(",", "."));
  const preview = useMemo(() => computeClinicSplit(kind, parsedPreviewGross, policy), [kind, parsedPreviewGross, policy]);

  const entrySummary = useMemo(() => {
    const active = (entriesQuery.data ?? []).filter((e) => e.status !== "cancelado");
    return {
      count: active.length,
      gross: active.reduce((s, e) => s + Number(e.gross_amount ?? 0), 0),
      doctor: active.reduce((s, e) => s + Number(e.doctor_amount ?? 0), 0),
      clinic: active.reduce((s, e) => s + Number(e.clinic_amount ?? 0), 0),
      platform: active.reduce((s, e) => s + Number(e.platform_amount ?? 0), 0),
    };
  }, [entriesQuery.data]);

  const t = q.data && financeTotals(q.data);
  const label = new Date(`${month}-15T12:00:00Z`).toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="outline" size="icon" aria-label="Mês anterior" onClick={() => move(-1)}><ChevronLeft size={18} /></Button>
          <h2 className="min-w-44 text-center text-xl font-black capitalize text-foreground">{label}</h2>
          <Button variant="outline" size="icon" aria-label="Próximo mês" onClick={() => move(1)}><ChevronRight size={18} /></Button>
        </div>

        <Button
          onClick={() => setModalOpen(true)}
          className="h-11 rounded-xl bg-emerald-700 px-5 font-bold text-white hover:bg-emerald-800"
        >
          <Plus size={18} className="mr-1.5" />
          Registrar consulta ou exame
        </Button>
      </div>

      {/* Regra vigente de repasse desta unidade */}
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-sm text-emerald-950">
        <p className="font-bold">
          {policy.is_1cor ? "Regra de repasse vigente — Unidade 1Cor (condição exclusiva):" : "Regra de repasse vigente da unidade parceira:"}
        </p>
        {policy.is_1cor ? (
          <ul className="mt-1.5 space-y-1 text-emerald-900">
            <li>• <strong>Consultas:</strong> <strong>{policy.consulta.platform_pct}% Planta y Raíz</strong> e <strong>{policy.consulta.clinic_pct}% Clínica</strong> sobre o valor cobrado.</li>
            <li>• <strong>Serviços e Exames da clínica</strong> (agendados, pagos e realizados): <strong>{policy.exame.platform_pct}% Planta y Raíz</strong> e <strong>{policy.exame.clinic_pct}% Clínica</strong>.</li>
          </ul>
        ) : (
          <ul className="mt-1.5 space-y-1 text-emerald-900">
            <li>• <strong>Todos os serviços (consultas e exames):</strong> <strong>{policy.consulta.doctor_pct}% Médico</strong> · <strong>{policy.consulta.platform_pct}% Planta y Raíz</strong> · <strong>{policy.consulta.clinic_pct}% Clínica</strong>.</li>
          </ul>
        )}
      </div>

      {/* Resumo dos registros financeiros manuais da clínica */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-base font-extrabold text-foreground">
            <FileText size={18} className="text-emerald-700" />
            Registros de Consultas e Exames ({entrySummary.count} no mês)
          </h3>
          <span className="text-xs text-muted-foreground">
            {policy.is_1cor ? "Cálculo automático 60/40 (consultas) e 5%/95% (exames)" : "Cálculo automático 60% Médico / 20% Planta y Raíz / 20% Clínica"}
          </span>
        </div>

        <dl className={`grid grid-cols-1 gap-px overflow-hidden rounded-2xl border border-border bg-border ${hasDoctorSplit ? "sm:grid-cols-4" : "sm:grid-cols-3"}`}>
          <div className="bg-background p-4">
            <dt className="text-xs font-medium text-muted-foreground">Total cobrado (registrado)</dt>
            <dd className="mt-1 text-2xl font-black tabular-nums text-foreground">{formatBRL(entrySummary.gross)}</dd>
          </div>
          {hasDoctorSplit && (
            <div className="bg-background p-4">
              <dt className="text-xs font-medium text-muted-foreground">Parte do Médico ({policy.consulta.doctor_pct}%)</dt>
              <dd className="mt-1 text-2xl font-black tabular-nums text-foreground">{formatBRL(entrySummary.doctor)}</dd>
            </div>
          )}
          <div className="bg-background p-4">
            <dt className="text-xs font-medium text-muted-foreground">
              {policy.is_1cor ? "Parte da Clínica (40% consultas / 95% exames)" : `Parte da Clínica (${policy.consulta.clinic_pct}%)`}
            </dt>
            <dd className="mt-1 text-2xl font-black tabular-nums text-emerald-700">{formatBRL(entrySummary.clinic)}</dd>
          </div>
          <div className="bg-background p-4">
            <dt className="text-xs font-medium text-muted-foreground">
              {policy.is_1cor ? "Parte Planta y Raíz (60% consultas / 5% exames)" : `Parte Planta y Raíz (${policy.consulta.platform_pct}%)`}
            </dt>
            <dd className="mt-1 text-2xl font-black tabular-nums text-foreground">{formatBRL(entrySummary.platform)}</dd>
          </div>
        </dl>

        {entriesQuery.isError ? (
          <p role="alert" className="text-sm text-destructive">Não foi possível carregar os registros financeiros.</p>
        ) : entriesQuery.isPending ? (
          <p className="text-sm text-muted-foreground">Carregando registros...</p>
        ) : !(entriesQuery.data?.length) ? (
          <div className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            Nenhuma consulta ou exame registrado manualmente neste mês. Clique em <strong>“Registrar consulta ou exame”</strong> para lançar.
          </div>
        ) : (
          <ul className="divide-y divide-border rounded-2xl border border-border bg-background">
            {entriesQuery.data.map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-center justify-between gap-4 p-4">
                <div className="min-w-[220px] flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={entry.kind === "consulta" ? "default" : "secondary"} className={entry.kind === "consulta" ? "bg-emerald-700 text-white" : ""}>
                      {Number(entry.doctor_pct ?? 0) > 0
                        ? `${entry.kind === "consulta" ? "Consulta" : "Exame/Serviço"} · ${Number(entry.doctor_pct)}/${Number(entry.platform_pct)}/${Number(entry.clinic_pct)}`
                        : `${entry.kind === "consulta" ? "Consulta" : "Exame/Serviço"} · ${Number(entry.platform_pct)}/${Number(entry.clinic_pct)}`}
                    </Badge>
                    <span className="font-bold text-foreground">{entry.service_name}</span>
                    {entry.reference_code && (
                      <span className="text-xs text-muted-foreground">Ref: {entry.reference_code}</span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Data: {new Date(`${entry.performed_date}T12:00:00Z`).toLocaleDateString("pt-BR", { timeZone: "UTC" })}
                    {entry.notes ? ` · ${entry.notes}` : ""}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-4">
                  <div className="text-right text-sm">
                    <p className="font-bold tabular-nums text-foreground">
                      Cobrado: {formatBRL(Number(entry.gross_amount))}
                    </p>
                    {Number(entry.doctor_pct ?? 0) > 0 && (
                      <p className="text-xs tabular-nums text-foreground">
                        Médico ({Number(entry.doctor_pct)}%): <strong>{formatBRL(Number(entry.doctor_amount ?? 0))}</strong>
                      </p>
                    )}
                    <p className="text-xs tabular-nums text-emerald-700">
                      Clínica ({Number(entry.clinic_pct)}%): <strong>{formatBRL(Number(entry.clinic_amount))}</strong>
                    </p>
                    <p className="text-xs tabular-nums text-muted-foreground">
                      Planta y Raíz ({Number(entry.platform_pct)}%): <strong>{formatBRL(Number(entry.platform_amount))}</strong>
                    </p>
                  </div>

                  <select
                    aria-label={`Situação de ${entry.service_name}`}
                    value={entry.status}
                    disabled={updateStatus.isPending}
                    onChange={(e) =>
                      updateStatus.mutate({
                        id: entry.id,
                        nextStatus: e.target.value as FinanceEntry["status"],
                      })
                    }
                    className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold text-foreground"
                  >
                    {(Object.keys(ENTRY_STATUS_LABEL) as FinanceEntry["status"][]).map((st) => (
                      <option key={st} value={st}>{ENTRY_STATUS_LABEL[st]}</option>
                    ))}
                  </select>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Pagamentos automáticos via Pix / Cartão da plataforma */}
      <div className="space-y-3 pt-2">
        <h3 className="text-base font-extrabold text-foreground">Pagamentos automáticos pela plataforma (Pix / Cartão)</h3>
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border bg-border md:grid-cols-4">
          {([["Recebido por Pix", t?.received], ["Clínica: aguarda atendimento", t?.waiting], ["Clínica: a receber", t?.due], ["Clínica: já repassado", t?.paid]] as const).map(([l, v]) => (
            <div key={l} className="bg-background p-5"><dt className="text-muted-foreground">{l}</dt><dd className="text-2xl font-black tabular-nums text-foreground">{v === undefined ? "—" : formatBRL(v)}</dd></div>
          ))}
        </dl>
        <p className="text-sm text-muted-foreground">
          Pago direto na clínica (agendamentos online): {t ? formatBRL(t.atClinic) : "—"}.
        </p>
        {q.isError ? <p role="alert" className="text-destructive">Não foi possível ler os pagamentos automáticos. Tente de novo em instantes.</p>
          : q.isPending ? <p className="text-muted-foreground">Carregando</p>
          : !q.data.length ? <p className="py-4 text-sm text-muted-foreground">Nenhum pagamento automático neste mês.</p> : (
            <ul className="divide-y divide-border border-y border-border">
              {q.data.map((r) => (
                <li key={r.code} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-4">
                  <div><p className="font-bold text-foreground">{r.service_name}</p><p className="text-sm text-muted-foreground">Código {r.code}, {r.situation === "na_clinica" || r.situation === "acertado" ? "atendido" : "pago"} em {new Date(r.paid_at).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</p></div>
                  <div className="sm:text-right"><p className="font-bold tabular-nums text-foreground">{r.clinic_amount === null ? "Divisão a definir" : `${formatBRL(Number(r.clinic_amount))} de ${formatBRL(Number(r.gross))}`}</p><p className="text-sm text-muted-foreground">{SITUATION[r.situation] ?? r.situation}</p></div>
                </li>
              ))}
            </ul>
          )}
      </div>

      {/* Janela de Registro Financeiro */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg font-black">
              <Calculator size={20} className="text-emerald-700" />
              Registrar Consulta ou Serviço/Exame
            </DialogTitle>
            <DialogDescription>
              Lançamento oficial de repasse desta unidade. Os percentuais são calculados automaticamente conforme a regra cadastrada.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-1">
            {/* Tipo de atendimento */}
            <div className="space-y-1.5">
              <Label>Tipo de atendimento</Label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setKind("consulta")}
                  className={`rounded-xl border p-3 text-left transition ${
                    kind === "consulta"
                      ? "border-emerald-700 bg-emerald-50 ring-2 ring-emerald-700/20"
                      : "border-border bg-background hover:bg-muted/40"
                  }`}
                >
                  <p className="text-sm font-extrabold text-foreground">Consulta</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {policy.consulta.doctor_pct > 0
                      ? `${policy.consulta.doctor_pct}% Méd · ${policy.consulta.platform_pct}% PyR · ${policy.consulta.clinic_pct}% Clín`
                      : `${policy.consulta.platform_pct}% Planta y Raíz · ${policy.consulta.clinic_pct}% Clínica`}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setKind("exame")}
                  className={`rounded-xl border p-3 text-left transition ${
                    kind === "exame"
                      ? "border-emerald-700 bg-emerald-50 ring-2 ring-emerald-700/20"
                      : "border-border bg-background hover:bg-muted/40"
                  }`}
                >
                  <p className="text-sm font-extrabold text-foreground">Serviço / Exame</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {policy.exame.doctor_pct > 0
                      ? `${policy.exame.doctor_pct}% Méd · ${policy.exame.platform_pct}% PyR · ${policy.exame.clinic_pct}% Clín`
                      : `${policy.exame.platform_pct}% Planta y Raíz · ${policy.exame.clinic_pct}% Clínica`}
                  </p>
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="fin-service-name">
                {kind === "consulta" ? "Nome da consulta" : "Nome do exame ou serviço"}
              </Label>
              <Input
                id="fin-service-name"
                value={serviceName}
                onChange={(e) => setServiceName(e.target.value)}
                placeholder={kind === "consulta" ? "Ex.: Consulta Cardiológica" : "Ex.: Ecocardiograma com Doppler"}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="fin-gross">Valor cobrado (R$)</Label>
                <Input
                  id="fin-gross"
                  inputMode="decimal"
                  value={grossInput}
                  onChange={(e) => setGrossInput(e.target.value)}
                  placeholder="Ex.: 350,00"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="fin-date">Data do atendimento</Label>
                <Input
                  id="fin-date"
                  type="date"
                  value={performedDate}
                  onChange={(e) => setPerformedDate(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="fin-status">Situação</Label>
                <select
                  id="fin-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as FinanceEntry["status"])}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground"
                >
                  <option value="agendado">Agendado</option>
                  <option value="pago">Pago</option>
                  <option value="realizado">Realizado (agendado + pago + feito)</option>
                  <option value="repassado">Repassado</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="fin-ref">Código / Guia (opcional)</Label>
                <Input
                  id="fin-ref"
                  value={referenceCode}
                  onChange={(e) => setReferenceCode(e.target.value)}
                  placeholder="Ex.: PYR-1024 ou Nº recibo"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="fin-notes">Observações (opcional — não informar dados sensíveis)</Label>
              <Textarea
                id="fin-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ex.: Forma de pagamento, turno ou observação administrativa"
              />
            </div>

            {/* Prévia do cálculo automático */}
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-sm">
              <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-emerald-800">
                <CheckCircle2 size={14} /> Prévia da divisão
              </p>
              <div className={`mt-2 grid gap-2 text-center ${preview.doctorPct > 0 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3"}`}>
                <div className="rounded-lg bg-white p-2 shadow-sm">
                  <p className="text-[11px] text-muted-foreground">Valor cobrado</p>
                  <p className="font-black tabular-nums text-foreground">{formatBRL(preview.gross)}</p>
                </div>
                {preview.doctorPct > 0 && (
                  <div className="rounded-lg bg-white p-2 shadow-sm">
                    <p className="text-[11px] text-muted-foreground">Médico ({preview.doctorPct}%)</p>
                    <p className="font-black tabular-nums text-foreground">{formatBRL(preview.doctorAmount)}</p>
                  </div>
                )}
                <div className="rounded-lg bg-white p-2 shadow-sm">
                  <p className="text-[11px] text-muted-foreground">Planta y Raíz ({preview.platformPct}%)</p>
                  <p className="font-black tabular-nums text-emerald-800">{formatBRL(preview.platformAmount)}</p>
                </div>
                <div className="rounded-lg bg-white p-2 shadow-sm">
                  <p className="text-[11px] text-muted-foreground">Clínica ({preview.clinicPct}%)</p>
                  <p className="font-black tabular-nums text-foreground">{formatBRL(preview.clinicAmount)}</p>
                </div>
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={createEntry.isPending}
              onClick={() => createEntry.mutate()}
              className="bg-emerald-700 font-bold text-white hover:bg-emerald-800"
            >
              {createEntry.isPending ? "Salvando..." : "Salvar registro"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
