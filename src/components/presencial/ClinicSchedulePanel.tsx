import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Edit3, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";

const db = supabase as any;
export const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const ROLES = [
  { id: "medico", label: "Médico(a)" },
  { id: "enfermagem", label: "Enfermagem" },
  { id: "tecnico", label: "Técnico(a)" },
  { id: "recepcao", label: "Recepção" },
  { id: "outro", label: "Outro" },
];

interface Shift {
  id: string;
  professional_name: string;
  role: string;
  council_id: string | null;
  weekday: number;
  start_time: string;
  end_time: string;
  room: string | null;
  notes: string | null;
}

const EMPTY = { id: "", professional_name: "", role: "medico", council_id: "", weekday: 1, start_time: "08:00", end_time: "12:00", room: "", notes: "" };

/** Escala semanal de profissionais e salas da unidade. */
export function ClinicSchedulePanel({ clinicId }: { clinicId: string }) {
  const qc = useQueryClient();
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);

  const q = useQuery({
    queryKey: ["clinic-schedule", clinicId],
    queryFn: async (): Promise<Shift[]> => {
      const { data, error } = await db.rpc("clinic_schedule_list", { _clinic: clinicId });
      if (error) throw error;
      return Array.isArray(data) ? data : [];
    },
  });

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (form.professional_name.trim().length < 2) return toast.error("Informe o nome do profissional.");
    if (form.end_time <= form.start_time) return toast.error("O fim do turno precisa ser depois do início.");
    setBusy(true);
    const { error } = await db.rpc("clinic_schedule_upsert", {
      _clinic: clinicId, _id: form.id || null, _name: form.professional_name, _role: form.role,
      _council: form.council_id, _weekday: Number(form.weekday), _start: form.start_time, _end: form.end_time,
      _room: form.room, _notes: form.notes,
    });
    setBusy(false);
    if (error) return toast.error("Não foi possível salvar o turno.");
    toast.success(form.id ? "Turno atualizado." : "Turno adicionado à escala.");
    setForm(EMPTY);
    qc.invalidateQueries({ queryKey: ["clinic-schedule", clinicId] });
  };

  const remove = async (s: Shift) => {
    if (!window.confirm(`Remover o turno de ${s.professional_name} (${WEEKDAYS[s.weekday]} ${s.start_time}–${s.end_time})?`)) return;
    const { error } = await db.rpc("clinic_schedule_delete", { _clinic: clinicId, _id: s.id });
    if (error) return toast.error("Não foi possível remover.");
    qc.invalidateQueries({ queryKey: ["clinic-schedule", clinicId] });
  };

  const shifts = q.data ?? [];

  return (
    <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><CalendarClock size={18} /> Escala da semana</CardTitle>
          <CardDescription>Quem atende em cada dia, horário e sala. Feriados e folgas continuam no bloqueio de horários da Agenda.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {q.isLoading && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="animate-spin" size={14} /> Carregando…</p>}
          {q.isError && <p className="text-sm text-destructive">Não foi possível carregar a escala agora.</p>}
          {!q.isLoading && !q.isError && shifts.length === 0 && <p className="text-sm text-muted-foreground">Nenhum turno cadastrado ainda.</p>}
          {WEEKDAYS.map((day, i) => {
            const list = shifts.filter((s) => s.weekday === i);
            if (!list.length) return null;
            return (
              <div key={day}>
                <p className="mb-1 text-xs font-black uppercase text-muted-foreground">{day}</p>
                <div className="space-y-1.5">
                  {list.map((s) => (
                    <div key={s.id} className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm">
                      <span>
                        <strong>{s.start_time}–{s.end_time}</strong> · {s.professional_name}
                        {s.council_id ? ` (${s.council_id})` : ""} · {ROLES.find((r) => r.id === s.role)?.label ?? s.role}
                        {s.room ? ` · sala ${s.room}` : ""}
                      </span>
                      <span className="flex gap-1">
                        <Button size="icon" variant="ghost" aria-label="Editar" onClick={() => setForm({ ...EMPTY, ...s, council_id: s.council_id ?? "", room: s.room ?? "", notes: s.notes ?? "" })}><Edit3 size={14} /></Button>
                        <Button size="icon" variant="ghost" aria-label="Remover" onClick={() => remove(s)}><Trash2 size={14} /></Button>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{form.id ? "Editar turno" : "Novo turno"}</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={save} className="space-y-3">
            <div className="space-y-1"><Label>Profissional</Label><Input value={form.professional_name} maxLength={120} onChange={(e) => setForm({ ...form, professional_name: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1"><Label>Função</Label>
                <select className="h-10 w-full rounded-md border border-input bg-background px-2 text-sm" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                  {ROLES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
                </select>
              </div>
              <div className="space-y-1"><Label>Registro (CRM/COREN)</Label><Input value={form.council_id} maxLength={40} onChange={(e) => setForm({ ...form, council_id: e.target.value })} /></div>
            </div>
            <div className="space-y-1"><Label>Dia</Label>
              <select className="h-10 w-full rounded-md border border-input bg-background px-2 text-sm" value={form.weekday} onChange={(e) => setForm({ ...form, weekday: Number(e.target.value) })}>
                {WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1"><Label>Início</Label><Input type="time" value={form.start_time} onChange={(e) => setForm({ ...form, start_time: e.target.value })} /></div>
              <div className="space-y-1"><Label>Fim</Label><Input type="time" value={form.end_time} onChange={(e) => setForm({ ...form, end_time: e.target.value })} /></div>
            </div>
            <div className="space-y-1"><Label>Sala / consultório</Label><Input value={form.room} maxLength={60} onChange={(e) => setForm({ ...form, room: e.target.value })} /></div>
            <div className="space-y-1"><Label>Observação</Label><Input value={form.notes} maxLength={500} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
            <div className="flex gap-2">
              <Button type="submit" disabled={busy} className="gap-1.5 font-bold">{busy ? <Loader2 className="animate-spin" size={14} /> : <Plus size={14} />} {form.id ? "Salvar" : "Adicionar"}</Button>
              {form.id && <Button type="button" variant="outline" onClick={() => setForm(EMPTY)}>Cancelar</Button>}
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
