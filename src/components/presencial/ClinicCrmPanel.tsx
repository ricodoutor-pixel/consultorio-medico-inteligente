import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Edit3, Loader2, Plus, Search, Trash2, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";

const db = supabase as any;

export interface ClinicCrmContact {
  id: string;
  name: string;
  contact_type: string;
  stage: string;
  phone: string | null;
  email: string | null;
  notes: string | null;
  source: string;
  created_at: string;
  updated_at: string;
}

export interface ClinicCapturedLead {
  id: string;
  name: string;
  perfil: string;
  canal: string;
  created_at: string;
}

const STAGES: Array<{ id: string; label: string; color: string }> = [
  { id: "novo", label: "Novo", color: "bg-sky-500/15 text-sky-700 border-sky-500/30" },
  { id: "em_contato", label: "Em contato", color: "bg-amber-500/15 text-amber-800 border-amber-500/30" },
  { id: "orcamento", label: "Orçamento enviado", color: "bg-orange-500/15 text-orange-800 border-orange-500/30" },
  { id: "pix_pendente", label: "Aguardando Pix", color: "bg-yellow-500/15 text-yellow-800 border-yellow-500/30" },
  { id: "agendado", label: "Agendado", color: "bg-emerald-500/15 text-emerald-700 border-emerald-500/30" },
  { id: "compareceu", label: "Compareceu", color: "bg-teal-500/15 text-teal-700 border-teal-500/30" },
  { id: "retorno", label: "Retorno pendente", color: "bg-indigo-500/15 text-indigo-700 border-indigo-500/30" },
  { id: "fidelizado", label: "Fidelizado", color: "bg-violet-500/15 text-violet-700 border-violet-500/30" },
  { id: "arquivado", label: "Arquivado", color: "bg-muted text-muted-foreground border-border" },
];

const TYPES: Array<{ id: string; label: string }> = [
  { id: "paciente", label: "Paciente" },
  { id: "lead", label: "Lead" },
  { id: "medico", label: "Médico / Parceiro" },
  { id: "convenio", label: "Convênio / Empresa" },
  { id: "fornecedor", label: "Fornecedor" },
  { id: "parceiro", label: "Parceiro local" },
];

const EMPTY_FORM = {
  id: "" as string,
  name: "",
  contact_type: "paciente",
  stage: "novo",
  phone: "",
  email: "",
  notes: "",
};

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });

export function ClinicCrmPanel({ clinicId }: { clinicId: string }) {
  const cache = useQueryClient();
  const [search, setSearch] = useState("");
  const [stageFilter, setStageFilter] = useState<string>("todos");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const q = useQuery({
    queryKey: ["clinic-crm", clinicId],
    queryFn: async () => {
      const { data, error } = await db.rpc("clinic_crm_list", { _clinic: clinicId });
      if (error) throw error;
      return (data ?? { contacts: [], leads: [] }) as {
        contacts: ClinicCrmContact[];
        leads: ClinicCapturedLead[];
      };
    },
  });

  const contacts = q.data?.contacts ?? [];
  const leads = q.data?.leads ?? [];

  const filtered = contacts.filter((c) => {
    const okStage = stageFilter === "todos" || c.stage === stageFilter;
    const term = search.trim().toLowerCase();
    const okSearch =
      !term ||
      c.name.toLowerCase().includes(term) ||
      (c.email ?? "").toLowerCase().includes(term) ||
      (c.notes ?? "").toLowerCase().includes(term);
    return okStage && okSearch;
  });

  const openNew = (preset?: Partial<typeof EMPTY_FORM>) => {
    setForm({ ...EMPTY_FORM, ...preset });
    setDialogOpen(true);
  };

  const openEdit = (c: ClinicCrmContact) => {
    setForm({
      id: c.id,
      name: c.name,
      contact_type: c.contact_type,
      stage: c.stage,
      phone: c.phone ?? "",
      email: c.email ?? "",
      notes: c.notes ?? "",
    });
    setDialogOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (form.name.trim().length < 2) {
      toast.error("Informe o nome do contato.");
      return;
    }
    setSaving(true);
    try {
      const { error } = await db.rpc("clinic_crm_upsert", {
        _clinic: clinicId,
        _id: form.id || null,
        _name: form.name.trim(),
        _contact_type: form.contact_type,
        _stage: form.stage,
        _phone: form.phone.trim() || null,
        _email: form.email.trim() || null,
        _notes: form.notes.trim() || null,
      });
      if (error) throw error;
      toast.success(form.id ? "Contato atualizado no CRM." : "Contato salvo no CRM.");
      setDialogOpen(false);
      void cache.invalidateQueries({ queryKey: ["clinic-crm", clinicId] });
      void cache.invalidateQueries({ queryKey: ["clinic-overview", clinicId] });
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível salvar o contato.");
    } finally {
      setSaving(false);
    }
  };

  const handleQuickStage = async (c: ClinicCrmContact, nextStage: string) => {
    try {
      const { error } = await db.rpc("clinic_crm_upsert", {
        _clinic: clinicId,
        _id: c.id,
        _name: c.name,
        _contact_type: c.contact_type,
        _stage: nextStage,
        _phone: c.phone,
        _email: c.email,
        _notes: c.notes,
      });
      if (error) throw error;
      toast.success(`Etapa alterada para "${STAGES.find((s) => s.id === nextStage)?.label ?? nextStage}".`);
      void cache.invalidateQueries({ queryKey: ["clinic-crm", clinicId] });
    } catch {
      toast.error("Não foi possível atualizar a etapa.");
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const { error } = await db.rpc("clinic_crm_delete", { _clinic: clinicId, _id: id });
      if (error) throw error;
      toast.success("Contato removido do CRM.");
      void cache.invalidateQueries({ queryKey: ["clinic-crm", clinicId] });
      void cache.invalidateQueries({ queryKey: ["clinic-overview", clinicId] });
    } catch {
      toast.error("Não foi possível remover o contato.");
    }
  };

  return (
    <div className="space-y-6">
      {/* Resumo de funil estilo Doctoralia */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-9">
        {STAGES.map((st) => {
          const count = contacts.filter((c) => c.stage === st.id).length;
          const active = stageFilter === st.id;
          return (
            <button
              key={st.id}
              type="button"
              onClick={() => setStageFilter(active ? "todos" : st.id)}
              className={`rounded-xl border p-3.5 text-left transition-all ${
                active ? "border-primary bg-primary/5 ring-2 ring-primary/20" : "border-border bg-card hover:border-primary/40"
              }`}
            >
              <p className="text-xs font-medium text-muted-foreground">{st.label}</p>
              <p className="mt-1 text-2xl font-black tabular-nums text-foreground">{count}</p>
            </button>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.45fr_1fr]">
        {/* Base de Contatos CRM */}
        <Card className="border-border">
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Users size={18} className="text-primary" /> CRM de Contatos da Clínica
              </CardTitle>
              <CardDescription>
                Organize pacientes, médicos parceiros, convênios e fornecedores em um só lugar.
              </CardDescription>
            </div>
            <Button onClick={() => openNew()} className="gap-1.5 font-bold">
              <Plus size={16} /> Novo contato
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar por nome, e-mail ou observação..."
                  className="pl-9"
                />
              </div>
              {stageFilter !== "todos" && (
                <Button variant="outline" onClick={() => setStageFilter("todos")}>
                  Limpar filtro
                </Button>
              )}
            </div>

            {q.isPending ? (
              <p className="py-6 text-center text-sm text-muted-foreground">Carregando CRM...</p>
            ) : filtered.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border p-8 text-center">
                <p className="text-sm font-medium text-foreground">Nenhum contato nesta visualização.</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Clique em "Novo contato" ou importe um lead captado ao lado.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border rounded-xl border border-border">
                {filtered.map((c) => {
                  const st = STAGES.find((s) => s.id === c.stage) ?? STAGES[0];
                  const tp = TYPES.find((t) => t.id === c.contact_type)?.label ?? c.contact_type;
                  return (
                    <div key={c.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-foreground">{c.name}</span>
                          <Badge variant="outline" className="text-[11px]">{tp}</Badge>
                          <Badge variant="outline" className={`text-[11px] ${st.color}`}>{st.label}</Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {[c.phone, c.email].filter(Boolean).join(" · ") || "Sem telefone/e-mail registrado"}
                        </p>
                        {c.notes && <p className="text-xs text-foreground/80 line-clamp-2">{c.notes}</p>}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <select
                          aria-label={`Etapa de ${c.name}`}
                          value={c.stage}
                          onChange={(e) => void handleQuickStage(c, e.target.value)}
                          className="h-8 rounded-md border border-input bg-background px-2 text-xs text-foreground"
                        >
                          {STAGES.map((s) => (
                            <option key={s.id} value={s.id}>{s.label}</option>
                          ))}
                        </select>
                        <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Editar" onClick={() => openEdit(c)}>
                          <Edit3 size={14} />
                        </Button>
                        <Button size="icon" variant="ghost" className="h-8 w-8 text-destructive" aria-label="Remover" onClick={() => void handleDelete(c.id)}>
                          <Trash2 size={14} />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Leads Captados na Página da Clínica */}
        <Card className="border-border">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Building2 size={18} className="text-primary" /> Leads Captados ({leads.length})
            </CardTitle>
            <CardDescription>
              Interessados que falaram com a Enfª Brisa na página pública da clínica. O contato direto com pacientes segue protegido pela Planta y Raiz.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {q.isPending ? (
              <p className="py-4 text-sm text-muted-foreground">Carregando leads...</p>
            ) : leads.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                Ainda não há leads captados nesta unidade. Assim que visitantes conversarem com a Enfª Brisa na página da clínica, eles aparecem aqui.
              </p>
            ) : (
              <div className="max-h-[420px] space-y-2.5 overflow-y-auto pr-1">
                {leads.map((l) => (
                  <div key={l.id} className="flex items-center justify-between gap-2 rounded-xl border border-border p-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-foreground">{l.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {l.perfil} · {fmtDate(l.created_at)}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="shrink-0 gap-1 text-xs"
                      onClick={() =>
                        openNew({
                          name: l.name,
                          contact_type: /m[eé]dico/i.test(l.perfil) ? "medico" : "lead",
                          stage: "novo",
                          notes: `Lead captado via ${l.canal} (${l.perfil}) em ${fmtDate(l.created_at)}.`,
                        })
                      }
                    >
                      <UserPlus size={13} /> CRM
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Modal Novo / Editar Contato */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{form.id ? "Editar contato no CRM" : "Novo contato no CRM"}</DialogTitle>
            <DialogDescription>
              Dados exclusivos do escritório virtual desta clínica.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="crm-name">Nome *</Label>
              <Input id="crm-name" required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="Nome completo ou empresa" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="crm-type">Categoria</Label>
                <select
                  id="crm-type"
                  value={form.contact_type}
                  onChange={(e) => setForm((f) => ({ ...f, contact_type: e.target.value }))}
                  className="h-10 w-full rounded-md border border-input bg-background px-2.5 text-sm text-foreground"
                >
                  {TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="crm-stage">Etapa</Label>
                <select
                  id="crm-stage"
                  value={form.stage}
                  onChange={(e) => setForm((f) => ({ ...f, stage: e.target.value }))}
                  className="h-10 w-full rounded-md border border-input bg-background px-2.5 text-sm text-foreground"
                >
                  {STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="crm-phone">Telefone / WhatsApp</Label>
                <Input id="crm-phone" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} placeholder="(11) 99999-9999" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="crm-email">E-mail</Label>
                <Input id="crm-email" type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} placeholder="contato@email.com" />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="crm-notes">Observações</Label>
              <Textarea id="crm-notes" rows={3} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} placeholder="Exame de interesse, convênio, histórico de contato..." />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>Cancelar</Button>
              <Button type="submit" disabled={saving} className="gap-1.5 font-bold">
                {saving && <Loader2 size={15} className="animate-spin" />} Salvar
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
