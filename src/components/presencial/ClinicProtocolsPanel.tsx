import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, Edit3, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";

const db = supabase as any;

export const PROTOCOL_CATEGORIES: Array<{ id: string; label: string }> = [
  { id: "protocolo_clinico", label: "Protocolo clínico" },
  { id: "preparo_exame", label: "Preparo de exame" },
  { id: "regra_operacional", label: "Regra da recepção" },
  { id: "tabela_servicos", label: "Tabela de serviços" },
];

interface Protocol {
  id: string;
  title: string;
  category: string;
  content: string;
  updated_at: string;
}

const EMPTY = { id: "", title: "", category: "protocolo_clinico", content: "" };

/** Biblioteca de protocolos da unidade: a equipe escreve, a IA gestora da clínica consulta. */
export function ClinicProtocolsPanel({ clinicId }: { clinicId: string }) {
  const qc = useQueryClient();
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  const q = useQuery({
    queryKey: ["clinic-protocols", clinicId],
    queryFn: async (): Promise<Protocol[]> => {
      const { data, error } = await db.rpc("clinic_protocols_list", { _clinic: clinicId });
      if (error) throw error;
      return Array.isArray(data) ? data : [];
    },
  });

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (form.title.trim().length < 2 || form.content.trim().length < 2) {
      toast.error("Preencha o título e o texto do protocolo.");
      return;
    }
    setBusy(true);
    const { error } = await db.rpc("clinic_protocols_upsert", {
      _clinic: clinicId,
      _id: form.id || null,
      _title: form.title,
      _category: form.category,
      _content: form.content,
    });
    setBusy(false);
    if (error) {
      toast.error("Não foi possível salvar. Tente de novo.");
      return;
    }
    toast.success(form.id ? "Protocolo atualizado." : "Protocolo adicionado à biblioteca.");
    setForm(EMPTY);
    qc.invalidateQueries({ queryKey: ["clinic-protocols", clinicId] });
  };

  const remove = async (p: Protocol) => {
    if (!window.confirm(`Remover o protocolo "${p.title}" da biblioteca?`)) return;
    const { error } = await db.rpc("clinic_protocols_delete", { _clinic: clinicId, _id: p.id });
    if (error) {
      toast.error("Não foi possível remover.");
      return;
    }
    toast.success("Protocolo removido.");
    qc.invalidateQueries({ queryKey: ["clinic-protocols", clinicId] });
  };

  const items = q.data ?? [];

  return (
    <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><BookOpen size={18} /> Biblioteca de protocolos da unidade</CardTitle>
          <CardDescription>
            Protocolos internos, preparo de exames e regras da recepção. A assistente de gestão consulta estes textos ao responder a equipe.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {q.isLoading && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="animate-spin" size={14} /> Carregando…</p>}
          {q.isError && <p className="text-sm text-destructive">Não foi possível carregar a biblioteca agora.</p>}
          {!q.isLoading && !q.isError && items.length === 0 && (
            <p className="text-sm text-muted-foreground">Nenhum protocolo ainda. Adicione o primeiro ao lado.</p>
          )}
          {items.map((p) => (
            <div key={p.id} className="rounded-xl border border-border p-3">
              <div className="flex items-start justify-between gap-2">
                <button type="button" className="text-left" onClick={() => setOpen(open === p.id ? null : p.id)}>
                  <p className="font-bold text-sm">{p.title}</p>
                  <Badge variant="outline" className="mt-1 text-[10px]">
                    {PROTOCOL_CATEGORIES.find((c) => c.id === p.category)?.label ?? p.category}
                  </Badge>
                </button>
                <div className="flex gap-1">
                  <Button size="icon" variant="ghost" aria-label="Editar" onClick={() => setForm({ id: p.id, title: p.title, category: p.category, content: p.content })}><Edit3 size={14} /></Button>
                  <Button size="icon" variant="ghost" aria-label="Remover" onClick={() => remove(p)}><Trash2 size={14} /></Button>
                </div>
              </div>
              {open === p.id && <p className="mt-2 whitespace-pre-wrap text-xs text-muted-foreground">{p.content}</p>}
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{form.id ? "Editar protocolo" : "Novo protocolo"}</CardTitle>
          <CardDescription>Não coloque dados de pacientes aqui: só regras e orientações da unidade.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={save} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="proto-title">Título</Label>
              <Input id="proto-title" value={form.title} maxLength={160} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="proto-cat">Tipo</Label>
              <select id="proto-cat" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {PROTOCOL_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="proto-content">Texto</Label>
              <Textarea id="proto-content" rows={9} maxLength={20000} value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} />
            </div>
            <div className="flex gap-2">
              <Button type="submit" disabled={busy} className="gap-1.5 font-bold">
                {busy ? <Loader2 className="animate-spin" size={14} /> : <Plus size={14} />} {form.id ? "Salvar" : "Adicionar"}
              </Button>
              {form.id && <Button type="button" variant="outline" onClick={() => setForm(EMPTY)}>Cancelar</Button>}
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
