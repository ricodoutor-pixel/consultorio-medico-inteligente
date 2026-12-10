import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Building2, CheckCircle2, Clock, FileText, Loader2, MessageCircle, RefreshCw, Search, Stethoscope, XCircle } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Navbar } from "@/components/Navbar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { downloadContractPdf } from "@/lib/b2b-contract";
import { geocodeBrazil, slugify } from "@/lib/clinic-route";
import { formatBRL } from "@/lib/pricing";
import { formatCNPJ } from "@/lib/validators";

const db = supabase as any;
const RECEITA = "https://solucoes.receita.fazenda.gov.br/servicos/cnpjreva/cnpjreva_solicitacao.asp";
const CFM = "https://portal.cfm.org.br/busca-medicos";
const DAYS = ["Seg", "Ter", "Qua", "Qui", "Sex"];
const FILTERS = [["all", "Todos"], ["pending_kyc", "Pendentes"], ["approved", "Aprovados"], ["blocked", "Rejeitados"]];

const STATUS: Record<string, { label: string; className: string }> = {
  pending_kyc: { label: "Pendente", className: "border-amber-500/40 bg-amber-500/10 text-amber-400" },
  approved: { label: "Aprovado", className: "border-emerald-500/40 bg-emerald-500/10 text-emerald-400" },
  rejected: { label: "Rejeitado", className: "border-red-500/40 bg-red-500/10 text-red-400" },
  suspended: { label: "Suspenso", className: "border-red-500/40 bg-red-500/10 text-red-400" },
};
const ERRORS: Record<string, string> = {
  contract_missing: "Esta clínica ainda não aceitou o contrato. Peça para refazer o cadastro.",
  notes_required: "Escreva o motivo.",
  not_approved: "Aprove o médico antes de montar a escala.",
  partner_clinics_active_has_point: "Informe o ponto da clínica no mapa.",
};
const errorText = (m = "") => Object.entries(ERRORS).find(([k]) => m.includes(k))?.[1] ?? "Não foi possível salvar. Tente de novo.";

const when = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
const wa = (p: string) => `https://wa.me/${p.length <= 11 ? `55${p}` : p}`;
const one = (v: any) => (Array.isArray(v) ? v[0] : v) ?? {};

interface Target { kind: "clinica" | "medico"; row: any; decision: "approved" | "pending_kyc" | "rejected" }

function Decision({ target, onClose, onDone }: { target: Target; onClose: () => void; onDone: () => void }) {
  const { kind, row, decision } = target;
  const [notes, setNotes] = useState(decision === "approved" ? "" : row.notes ?? "");
  const [point, setPoint] = useState({ lat: String(row.latitude ?? ""), lng: String(row.longitude ?? "") });
  const [busy, setBusy] = useState(false);
  const map = kind === "clinica" && decision === "approved";
  const lat = Number(point.lat), lng = Number(point.lng);
  const hasPoint = point.lat.trim() !== "" && point.lng.trim() !== "" && lat >= -34 && lat <= 6 && lng >= -74 && lng <= -28;

  const locate = async () => {
    setBusy(true);
    const p = await geocodeBrazil([row.address, row.city, row.state].filter(Boolean).join(", ")).catch(() => null)
      ?? (row.zip_code ? await geocodeBrazil(row.zip_code).catch(() => null) : null);
    setBusy(false);
    if (p) setPoint({ lat: String(p.lat), lng: String(p.lng) });
    else toast.error("Endereço não encontrado. Digite latitude e longitude.");
  };

  const confirm = async () => {
    if (map && !hasPoint) return void toast.error("Informe o ponto da clínica no mapa.");
    if (decision !== "approved" && notes.trim().length < 5) return void toast.error("Escreva o motivo.");
    setBusy(true);
    const call = (slug?: string) => kind === "medico"
      ? db.rpc("admin_review_prescriber", { _id: row.id, _decision: decision, _notes: notes })
      : db.rpc("admin_review_clinic", { _id: row.id, _decision: decision, _notes: notes, _slug: slug ?? null, _lat: map ? lat : null, _lng: map ? lng : null });
    const slug = slugify(`${row.title} ${row.city ?? ""}`);
    let { error } = await call(slug);
    // Outra unidade com o mesmo nome na mesma cidade.
    if (error?.code === "23505") ({ error } = await call(`${slug.slice(0, 54)}-${String(row.id).slice(0, 5)}`));
    setBusy(false);
    if (error) return void toast.error(errorText(error.message));
    toast.success(decision === "approved" ? (map ? "Clínica aprovada e publicada no mapa." : "Médico aprovado.") : "Decisão salva.");
    onDone();
    onClose();
  };

  const title = decision === "approved" ? (map ? "Aprovar e liberar no mapa" : "Aprovar médico") : decision === "rejected" ? "Rejeitar cadastro" : "Solicitar ajuste";
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>{row.title}</DialogDescription></DialogHeader>
        <div className="space-y-4">
          {decision !== "approved" && row.kyc_status === "approved" && (
            <p className="flex items-start gap-1.5 text-sm text-amber-400"><AlertTriangle size={16} className="mt-0.5 shrink-0" /> {kind === "clinica" ? "A clínica sai do mapa até nova aprovação." : "O médico sai da escala das clínicas."} Consultas já pagas continuam na agenda: avise os pacientes.</p>
          )}
          {map && (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">{row.address}, {row.city}/{row.state}</p>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5"><Label htmlFor="kyc-lat">Latitude</Label><Input id="kyc-lat" inputMode="decimal" value={point.lat} onChange={(e) => setPoint({ ...point, lat: e.target.value.replace(",", ".") })} /></div>
                <div className="space-y-1.5"><Label htmlFor="kyc-lng">Longitude</Label><Input id="kyc-lng" inputMode="decimal" value={point.lng} onChange={(e) => setPoint({ ...point, lng: e.target.value.replace(",", ".") })} /></div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Button variant="outline" size="sm" disabled={busy} onClick={() => void locate()}>Buscar pelo endereço</Button>
                {hasPoint && <a href={`https://www.google.com/maps?q=${lat},${lng}`} target="_blank" rel="noopener noreferrer" className="text-sm text-primary underline">Conferir o ponto no mapa</a>}
              </div>
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="kyc-notes">{decision === "approved" ? "Observação (opcional)" : kind === "medico" && decision === "pending_kyc" ? "O que o médico precisa ajustar (ele verá este texto)" : "Motivo"}</Label>
            <Textarea id="kyc-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          <Button className="w-full font-bold" variant={decision === "rejected" ? "destructive" : "default"} disabled={busy} onClick={() => void confirm()}>{busy ? <Loader2 className="animate-spin" size={16} aria-label="Salvando" /> : title}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Schedule({ doctor, clinics, schedules, onDone }: { doctor: any; clinics: any[]; schedules: any[]; onDone: () => void }) {
  const [clinic, setClinic] = useState("");
  const [days, setDays] = useState<number[]>([]);
  const mine = schedules.filter((s) => s.application_id === doctor.id);
  const current = clinics.find((c) => c.id === clinic);
  const replaces = current?.doctor_name && current.doctor_name !== doctor.title ? current.doctor_name : null;
  const save = async () => {
    const { error } = await db.rpc("admin_schedule_prescriber", { _application: doctor.id, _clinic: clinic, _weekdays: [...days].sort() });
    if (error) return void toast.error(errorText(error.message));
    toast.success("Escala salva.");
    setClinic("");
    setDays([]);
    onDone();
  };
  return (
    <div className="space-y-3 border-t border-border pt-3">
      {mine.map((s) => <p key={s.clinic_id} className="text-sm text-foreground">Atende em {clinics.find((c) => c.id === s.clinic_id)?.name ?? "clínica"}: {s.weekdays.map((d: number) => DAYS[d - 1]).join(", ")}</p>)}
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label={`Clínica para ${doctor.title}`} value={clinic} onChange={(e) => setClinic(e.target.value)} className="h-9 max-w-full rounded-md border border-input bg-background px-2 text-sm text-foreground">
          <option value="">Escolha a clínica</option>
          {clinics.filter((c) => c.kyc_status === "approved").map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        {DAYS.map((d, i) => (
          <Button key={d} size="sm" variant={days.includes(i + 1) ? "default" : "outline"} aria-pressed={days.includes(i + 1)}
            onClick={() => setDays((p) => (p.includes(i + 1) ? p.filter((x) => x !== i + 1) : [...p, i + 1]))}>{d}</Button>
        ))}
        <Button size="sm" disabled={!clinic || !days.length} onClick={() => void save()}>Salvar escala</Button>
      </div>
      {replaces && <p className="flex items-center gap-1.5 text-sm text-amber-400"><AlertTriangle size={14} /> Substitui {replaces} na página da clínica.</p>}
    </div>
  );
}

function Payouts({ rows, onDone }: { rows: any[]; onDone: () => void }) {
  const mark = async (id: string) => {
    const { data, error } = await db.from("clinic_booking_splits").update({ status: "repassado", updated_at: new Date().toISOString() }).eq("booking_id", id).select("booking_id");
    if (error || !data?.length) return void toast.error("Não foi possível salvar.");
    toast.success("Acerto marcado.");
    onDone();
  };
  if (!rows.length) return <p className="text-muted-foreground">Nenhum atendimento presencial para acertar ainda.</p>;
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">O sistema só calcula. Faça o Pix e depois marque como repassado. Exame pago na clínica: ela fica com a parte dela e repassa a do médico e a da Planta y Raíz.</p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[44rem] text-left text-sm">
          <thead className="text-muted-foreground"><tr>{["Atendimento", "Unidade", "Valor", "Médico", "Clínica", "Planta y Raíz", "Repasse"].map((h) => <th key={h} className="py-2 pr-4 font-semibold">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-border text-foreground">
            {rows.map((r) => {
              const b = one(r.clinic_bookings);
              return (
                <tr key={r.booking_id}>
                  <td className="py-3 pr-4">{b.service_name}. {b.code}{b.scheduled_at && `, ${when(b.scheduled_at)}`}</td>
                  <td className="py-3 pr-4">{one(b.partner_clinics).name}</td>
                  {[r.gross, r.doctor_amount, r.clinic_amount, r.platform_amount].map((v, i) => <td key={i} className="py-3 pr-4 tabular-nums">{formatBRL(Number(v))}</td>)}
                  <td className="py-3">
                    {r.status === "a_cobrar" ? <Button size="sm" variant="outline" onClick={() => void mark(r.booking_id)}>Cobrar da clínica: marcar acertado</Button>
                      : r.status !== "a_repassar" ? <span className="text-muted-foreground">{r.status === "repassado" ? "Repassado" : "Cancelado"}</span>
                      : b.status === "done" ? <Button size="sm" variant="outline" onClick={() => void mark(r.booking_id)}>Marcar repassado</Button>
                      : <span className="text-muted-foreground">Aguarda o atendimento</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function AdminClinicsKyc() {
  const cache = useQueryClient();
  const [tab, setTab] = useState("clinica");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [target, setTarget] = useState<Target | null>(null);
  const [contract, setContract] = useState<any>(null);

  const q = useQuery({
    queryKey: ["admin-clinics-kyc"],
    queryFn: async () => {
      const res = await Promise.all([
        db.from("partner_clinics").select("*, partner_clinic_contacts(*)").order("created_at", { ascending: false }).limit(1000),
        db.from("prescriber_in_person_applications").select("*").order("created_at", { ascending: false }).limit(1000),
        db.from("b2b_contract_acceptances").select("*").order("accepted_at", { ascending: false }).limit(1000),
        db.from("clinic_prescriber_schedule").select("*"),
        db.from("clinic_booking_splits").select("*, clinic_bookings(code, service_name, scheduled_at, status, partner_clinics(name))").order("created_at", { ascending: false }).limit(500),
      ]);
      const failed = res.find((r) => r.error);
      if (failed) throw failed.error;
      const [clinics, doctors, contracts, schedules, splits] = res.map((r) => r.data as any[]);
      const rows = [
        ...clinics.map((c) => {
          const p = one(c.partner_clinic_contacts);
          return {
            ...c, kind: "clinica" as const, title: c.name, notes: p.kyc_notes, contact: p, phone: p.whatsapp, contract: contracts.find((a) => a.clinic_id === c.id),
            find: [c.name, p.cnpj, p.responsible_name, p.email, c.city, c.state, c.specialty],
          };
        }),
        ...doctors.map((d) => ({
          ...d, kind: "medico" as const, title: d.doctor_name, notes: d.kyc_notes, contract: contracts.find((a) => a.kind === "medico" && a.user_id === d.user_id),
          find: [d.doctor_name, d.crm_number, d.crm_uf, d.email, ...d.cities_states],
        })),
      ] as any[];
      return { rows, clinics, schedules, splits };
    },
  });
  const reload = () => {
    for (const k of ["admin-clinics-kyc", "admin-partner-clinics", "partner-clinics"]) void cache.invalidateQueries({ queryKey: [k] });
  };

  const openDocument = async (path: string) => {
    const popup = window.open("", "_blank");
    if (popup) popup.opener = null;
    const { data, error } = await supabase.storage.from("doctor-kyc-documents").createSignedUrl(path, 300);
    if (error || !data) { popup?.close(); return void toast.error("Não foi possível abrir o documento."); }
    if (popup) popup.location.href = data.signedUrl;
  };

  const all = q.data?.rows.filter((r) => r.kind === tab) ?? [];
  const term = search.trim().toLowerCase();
  const digits = /^[\d./\s-]{3,}$/.test(term) ? term.replace(/\D/g, "") : "";
  const list = all.filter((r) =>
    (filter === "all" || r.kyc_status === filter || (filter === "blocked" && ["rejected", "suspended"].includes(r.kyc_status))) &&
    (!term || r.find.some((f: unknown) => String(f ?? "").toLowerCase().includes(term) || (digits && String(f ?? "").replace(/\D/g, "").includes(digits)))));
  const count = (s: string[]) => (q.data ? all.filter((r) => s.includes(r.kyc_status)).length : "—");
  const kpis = [
    { label: "Total", value: q.data ? all.length : "—", icon: Building2, tone: "text-foreground" },
    { label: "Pendentes", value: count(["pending_kyc"]), icon: Clock, tone: "text-amber-400" },
    { label: "Aprovados", value: count(["approved"]), icon: CheckCircle2, tone: "text-emerald-400" },
    { label: "Rejeitados", value: count(["rejected", "suspended"]), icon: XCircle, tone: "text-red-400" },
  ];

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <Navbar />
      <main className="container mx-auto max-w-7xl px-4 pb-24 pt-24">
        <div className="mb-8 flex flex-col items-start justify-between gap-4 md:flex-row md:items-center">
          <div>
            <h1 className="flex items-center gap-3 font-display text-2xl font-black md:text-4xl">
              <Building2 className="h-8 w-8 shrink-0 text-primary md:h-10 md:w-10" /> <span>KYC de <span className="text-gradient-green">Clínicas e Médicos</span></span>
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">Confira documentos e contrato. Só quem você aprovar entra no mapa.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" className="rounded-xl" disabled={q.isFetching} onClick={reload}><RefreshCw size={14} className={`mr-1.5 ${q.isFetching ? "animate-spin" : ""}`} /> Sincronizar</Button>
            <Button size="sm" variant="outline" className="rounded-xl" asChild><Link to="/admin/rede-presencial">Editar clínicas</Link></Button>
            <Button size="sm" className="rounded-xl font-bold" asChild><Link to="/presencial">Ver mapa</Link></Button>
          </div>
        </div>

        {q.isError && <p role="alert" className="mb-6 rounded-lg border border-destructive/40 p-4 text-destructive">Não foi possível ler os cadastros. Se a atualização do banco da rede presencial ainda não foi aplicada, esta tela abre logo depois dela.</p>}

        <Tabs value={tab} onValueChange={(v) => { setTab(v); setFilter("all"); }} className="space-y-6">
          <TabsList><TabsTrigger value="clinica">Clínicas</TabsTrigger><TabsTrigger value="medico">Médicos</TabsTrigger><TabsTrigger value="repasses">Repasses</TabsTrigger></TabsList>
          {tab !== "repasses" && (
            <>
              <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                {kpis.map((k) => (
                  <Card key={k.label} className="border-border bg-card/60"><CardContent className="flex items-center justify-between p-4">
                    <div><p className="text-xs font-bold text-muted-foreground">{k.label}</p><p className={`mt-1 text-2xl font-black ${k.tone}`}>{k.value}</p></div>
                    <k.icon className={`h-8 w-8 opacity-40 ${k.tone}`} />
                  </CardContent></Card>
                ))}
              </div>
              <div className="flex flex-col gap-3 md:flex-row">
                <div className="relative flex-1"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" /><Input aria-label="Buscar" placeholder="Buscar por nome, CNPJ, CRM ou cidade" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" /></div>
                <div className="flex flex-wrap gap-2">{FILTERS.map(([k, l]) => <Button key={k} size="sm" variant={filter === k ? "default" : "outline"} aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</Button>)}</div>
              </div>
            </>
          )}
          {["clinica", "medico"].map((kind) => (
            <TabsContent key={kind} value={kind} className="space-y-4">
              {q.isPending && <p className="text-muted-foreground">Carregando</p>}
              {q.data && !list.length && <p className="text-muted-foreground">Nenhum cadastro aqui ainda.</p>}
              {q.data && list.map((r) => {
                const st = STATUS[r.kyc_status] ?? STATUS.pending_kyc;
                return (
                  <Card key={r.id} className="border-border bg-card/60"><CardContent className="space-y-3 p-4">
                    <div className="flex flex-col gap-4 lg:flex-row lg:justify-between">
                      <div className="min-w-0 space-y-1 break-words text-sm text-muted-foreground">
                        <p className="flex flex-wrap items-center gap-2 text-base font-bold text-foreground">{r.title}<Badge variant="outline" className={st.className}>{st.label}</Badge></p>
                        {r.kind === "clinica" ? (
                          <>
                            <p>{r.specialty}. {r.address}, {r.city}/{r.state}{r.zip_code && `, CEP ${r.zip_code}`}</p>
                            {r.contact.cnpj && <p>CNPJ {formatCNPJ(r.contact.cnpj)} · <a href={RECEITA} target="_blank" rel="noopener noreferrer" className="text-primary underline">Consultar na Receita</a> · {r.contact.responsible_name}{r.contact.email && ` · ${r.contact.email}`}</p>}
                            <p>{r.has_own_prescriber ? "Já tem médico prescritor" : `Quer receber médico ${r.requested_weekly_days}x por semana`}{r.contact.wants_digital_management && ". Quer conhecer a gestão digital"}{r.contact.split_doctor_pct != null && `. Divisão da consulta ${r.contact.split_doctor_pct}/${r.contact.split_clinic_pct}/${r.contact.split_platform_pct}`}</p>
                          </>
                        ) : (
                          <>
                            <p>CRM-{r.crm_uf} {r.crm_number} · <a href={CFM} target="_blank" rel="noopener noreferrer" className="text-primary underline">Consultar no CFM</a> · {r.email}</p>
                            <p>{r.cities_states.join(", ")}. {r.preferred_days_per_week}x por semana{r.availability_notes && `. ${r.availability_notes}`}</p>
                          </>
                        )}
                        <p>Cadastro em {when(r.created_at)}. {r.contract ? `Contrato ${r.contract.contract_version} aceito em ${when(r.contract.accepted_at)}.` : "Sem contrato aceito."}</p>
                        {r.notes && <p className="text-foreground">Observação: {r.notes}</p>}
                      </div>
                      <div className="flex shrink-0 flex-wrap content-start gap-2 lg:max-w-sm lg:justify-end">
                        {r.contract && <Button size="sm" variant="outline" className="gap-1" onClick={() => setContract(r.contract)}><FileText size={14} /> Contrato</Button>}
                        {r.crm_document_path && <Button size="sm" variant="outline" className="gap-1" onClick={() => void openDocument(r.crm_document_path)}><Stethoscope size={14} /> Ver CRM</Button>}
                        {r.phone && <Button size="sm" variant="outline" className="gap-1" asChild><a href={wa(r.phone)} target="_blank" rel="noopener noreferrer"><MessageCircle size={14} /> WhatsApp</a></Button>}
                        {r.kyc_status !== "approved" && <Button size="sm" className="font-bold" onClick={() => setTarget({ kind: r.kind, row: r, decision: "approved" })}>{r.kind === "clinica" ? "Aprovar e liberar no mapa" : "Aprovar"}</Button>}
                        <Button size="sm" variant="outline" onClick={() => setTarget({ kind: r.kind, row: r, decision: "pending_kyc" })}>Solicitar ajuste</Button>
                        {r.kyc_status !== "rejected" && <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setTarget({ kind: r.kind, row: r, decision: "rejected" })}>Rejeitar</Button>}
                      </div>
                    </div>
                    {r.kind === "medico" && r.kyc_status === "approved" && <Schedule doctor={r} clinics={q.data.clinics} schedules={q.data.schedules} onDone={reload} />}
                  </CardContent></Card>
                );
              })}
            </TabsContent>
          ))}
          <TabsContent value="repasses">{q.data && <Payouts rows={q.data.splits} onDone={reload} />}</TabsContent>
        </Tabs>
      </main>
      {target && <Decision target={target} onClose={() => setTarget(null)} onDone={reload} />}
      <Dialog open={Boolean(contract)} onOpenChange={(o) => !o && setContract(null)}>
        <DialogContent className="max-h-[90dvh] max-w-3xl overflow-y-auto">
          <DialogHeader><DialogTitle>Contrato aceito</DialogTitle><DialogDescription>{contract && `${contract.signer_name}, ${contract.signer_role}, ${when(contract.accepted_at)}`}</DialogDescription></DialogHeader>
          {contract && (
            <div className="space-y-4">
              <p className="whitespace-pre-wrap text-sm text-foreground">{contract.snapshot}</p>
              <p className="break-all text-xs text-muted-foreground">Código de integridade: {contract.snapshot_sha256}{contract.ip && `. IP ${contract.ip}`}</p>
              <Button onClick={() => void downloadContractPdf(`${contract.snapshot}\n\nCódigo de integridade (SHA-256): ${contract.snapshot_sha256}${contract.ip ? `\nIP: ${contract.ip}` : ""}`, `contrato-${contract.kind}-${String(contract.id).slice(0, 8)}.pdf`)}>Baixar PDF</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
