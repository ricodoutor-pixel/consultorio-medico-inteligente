import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CarFront, ChevronLeft, ChevronRight, ExternalLink, Lock, LockOpen, MapPinCheck, MessageCircle } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Navbar } from "@/components/Navbar";
import { ClinicAgentPanel, useClinicAgent } from "@/components/presencial/ClinicAgentPanel";
import { ClinicBrisa } from "@/components/presencial/ClinicBrisa";
import { ClinicFinance } from "@/components/presencial/ClinicFinance";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAccount } from "@/contexts/AccountContext";
import { useLightPage } from "@/hooks/useLightPage";
import { supabase } from "@/integrations/supabase/client";
import { addDays, mondayOf, todaySP } from "@/lib/clinic-report";
import { formatKm, formatMinutes } from "@/lib/clinic-route";
import { formatBRL } from "@/lib/pricing";
import { cn } from "@/lib/utils";

const db = supabase as any;
const TZ = "America/Sao_Paulo";
const hour = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const dayLabel = (ymd: string) => new Date(`${ymd}T12:00:00Z`).toLocaleDateString("pt-BR", { timeZone: "UTC", weekday: "short", day: "2-digit", month: "2-digit" });
// São Paulo não tem horário de verão desde 2019: sempre -03:00.
const slotIso = (ymd: string, hm: string) => new Date(`${ymd}T${hm}:00-03:00`).toISOString();
const waLink = (p: string) => `https://wa.me/${p.length <= 11 ? `55${p}` : p}`;

const APPLICATION: Record<string, string> = {
  pending_kyc: "cadastro em análise. Entramos em contato em até 12 horas para conferir os documentos.",
  approved: "cadastro aprovado. A equipe está liberando o seu acesso ao painel.",
  rejected: "cadastro não aprovado. Fale com a equipe para entender o motivo.",
  suspended: "cadastro suspenso. Fale com a equipe.",
};

interface Clinic { id: string; name: string; slug: string; unit_label: string | null; slot_hours: number[]; exam_times: string[] | null; exam_times_saturday: string[]; closed_from: string | null; closed_until: string | null }
interface Booking {
  id: string; code: string; patient_name: string; patient_whatsapp: string; service_name: string; kind: string; amount: number;
  scheduled_at: string; status: string; attendance: string | null; paid: boolean;
  trip_status: string | null; trip_km: number | null; trip_minutes: number | null; trip_updated_at: string | null;
}

function situation(b: Booking): { text: string; strong: boolean } {
  if (b.status === "done") return { text: "Realizado", strong: false };
  if (b.status === "paid_conflict") return { text: "Remarcar: horário ocupado", strong: true };
  if (b.attendance === "no_show") return { text: "Faltou", strong: false };
  if (b.attendance === "arrived" || b.trip_status === "arrived") return { text: "Na clínica", strong: true };
  if (b.status === "pending_payment") return { text: "Aguardando Pix", strong: false };
  return b.paid ? { text: "Pago", strong: true } : { text: "Reserva, não pago", strong: false };
}

function Trip({ b, now }: { b: Booking; now: number }) {
  if (!b.trip_status || !b.trip_updated_at || b.status === "done" || b.attendance) return null;
  if (b.trip_status === "arrived") return <p className="flex items-center gap-2 font-semibold text-primary"><MapPinCheck size={18} /> Avisou que chegou às {hour(b.trip_updated_at)}</p>;
  const stale = now - new Date(b.trip_updated_at).getTime() > 5 * 60_000;
  return (
    <p className={cn("flex items-center gap-2 font-semibold", stale ? "text-muted-foreground" : "text-primary")}>
      <CarFront size={18} className="shrink-0" />
      <span>
        {stale ? `Sem sinal desde ${hour(b.trip_updated_at)}` : "A caminho"}
        {b.trip_km !== null && `, a ${formatKm(Number(b.trip_km))}`}
        {!stale && b.trip_minutes !== null && `, chega em ${formatMinutes(b.trip_minutes)}`}
      </span>
    </p>
  );
}

function BookingRow({ b, now, onMark, busy }: { b: Booking; now: number; busy: boolean; onMark: (id: string, a: string) => void }) {
  const s = situation(b);
  const open = ["paid", "reserved"].includes(b.status) && b.attendance !== "no_show";
  const nearly = new Date(b.scheduled_at).getTime() - now < 3_600_000;
  return (
    <li className="grid gap-3 py-5 md:grid-cols-[5rem_1fr_auto] md:items-center">
      <p className="text-2xl font-black tabular-nums text-foreground">{hour(b.scheduled_at)}</p>
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2"><p className="text-lg font-bold text-foreground">{b.patient_name}</p><Badge variant={s.strong ? "default" : "outline"}>{s.text}</Badge></div>
        <p className="text-muted-foreground">{b.service_name}, {formatBRL(Number(b.amount))}. Código {b.code}</p>
        <Trip b={b} now={now} />
      </div>
      <div className="flex flex-wrap gap-2">
        {open && b.attendance !== "arrived" && <Button size="sm" variant="outline" disabled={busy} onClick={() => onMark(b.id, "arrived")}>Chegou</Button>}
        {open && nearly && <Button size="sm" disabled={busy} onClick={() => onMark(b.id, "done")}>Realizado</Button>}
        {open && nearly && <Button size="sm" variant="ghost" disabled={busy} onClick={() => onMark(b.id, "no_show")}>Faltou</Button>}
        {(b.status === "done" || (b.attendance && ["paid", "reserved"].includes(b.status))) && <Button size="sm" variant="ghost" disabled={busy} onClick={() => onMark(b.id, "undo")}>Desfazer</Button>}
        <Button size="sm" variant="outline" asChild className="min-h-11 gap-1"><a href={waLink(b.patient_whatsapp)} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp de ${b.patient_name}`}><MessageCircle size={16} /> WhatsApp</a></Button>
      </div>
    </li>
  );
}

function Dashboard({ clinic }: { clinic: Clinic }) {
  const cache = useQueryClient();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);
  const today = todaySP(new Date(now));
  const [week, setWeek] = useState(() => mondayOf(todaySP()));
  const [day, setDay] = useState(() => todaySP());
  const [busy, setBusy] = useState(false);
  const agentQ = useClinicAgent(clinic.id);

  const agenda = (from: string, to: string) => async () => {
    const { data, error } = await db.rpc("clinic_agenda", { _clinic: clinic.id, _from: from, _to: to });
    if (error) throw error;
    return (data ?? []) as Booking[];
  };
  const todayQ = useQuery({ queryKey: ["clinic-agenda", clinic.id, today, today], refetchInterval: 15_000, queryFn: agenda(today, today) });
  const sunday = addDays(week, 6);
  const weekQ = useQuery({ queryKey: ["clinic-agenda", clinic.id, week, sunday], refetchInterval: 30_000, queryFn: agenda(week, sunday) });
  const blocksQ = useQuery({
    queryKey: ["clinic-blocks", clinic.id, week],
    queryFn: async () => {
      const { data, error } = await db.rpc("clinic_blocked_slots", { _clinic: clinic.id, _from: week, _to: sunday });
      if (error) throw error;
      return (data as string[]).map((x) => new Date(x).toISOString());
    },
  });

  const run = async (call: () => PromiseLike<{ error: unknown }>, fail: string) => {
    setBusy(true);
    const { error } = await call();
    setBusy(false);
    if (error) toast.error(fail);
    void cache.invalidateQueries({ queryKey: ["clinic-agenda", clinic.id] });
    void cache.invalidateQueries({ queryKey: ["clinic-blocks", clinic.id] });
  };
  const mark = (id: string, action: string) => void run(() => db.rpc("clinic_mark_attendance", { _booking: id, _action: action }), "Não foi possível atualizar.");
  const block = (at: string, on: boolean) => void run(() => db.rpc("clinic_set_block", { _clinic: clinic.id, _at: at, _blocked: on }), "Não foi possível mudar o horário.");

  const list = todayQ.data ?? [];
  const waiting = list.filter((b) => ["paid", "reserved"].includes(b.status) && b.attendance !== "no_show");
  const kpis: [string, number][] = [
    ["Hoje", list.filter((b) => ["paid", "reserved", "done"].includes(b.status)).length],
    ["A caminho", waiting.filter((b) => b.trip_status === "on_the_way" && !b.attendance).length],
    ["Na clínica", waiting.filter((b) => b.attendance === "arrived" || b.trip_status === "arrived").length],
    ["Realizados", list.filter((b) => b.status === "done").length],
  ];

  const dayBookings = (weekQ.data ?? []).filter((b) => todaySP(new Date(b.scheduled_at)) === day);
  const closed = Boolean(clinic.closed_from && clinic.closed_until && day >= clinic.closed_from && day <= clinic.closed_until);
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
  const times = weekday === 0 ? [] : weekday === 6 ? clinic.exam_times_saturday.map((t) => t.slice(0, 5))
    : [...new Set([...clinic.slot_hours.map((h) => `${String(h).padStart(2, "0")}:00`), ...(clinic.exam_times ?? []).map((t) => t.slice(0, 5))])].sort();
  const moveWeek = (n: number) => { const w = addDays(week, n); setWeek(w); setDay(w); };

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-balance text-3xl font-black tracking-tight text-foreground">{clinic.name}</h1>
          <p className="text-lg font-semibold text-primary">Escritório virtual</p>
          {clinic.unit_label && <p className="max-w-2xl text-muted-foreground">{clinic.unit_label}</p>}
        </div>
        <Button variant="outline" asChild className="gap-2"><Link to={`/presencial/${clinic.slug}`}><ExternalLink size={16} /> Ver a página da clínica</Link></Button>
      </header>

      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border bg-border md:grid-cols-4">
        {kpis.map(([l, n]) => (
          <div key={l} className="bg-background p-5"><dt className="text-muted-foreground">{l}</dt><dd className="text-4xl font-black tabular-nums text-foreground">{todayQ.isSuccess ? n : "—"}</dd></div>
        ))}
      </dl>

      <Tabs defaultValue="hoje" className="space-y-4">
        <TabsList><TabsTrigger value="hoje">Hoje</TabsTrigger><TabsTrigger value="agenda">Agenda</TabsTrigger><TabsTrigger value="financeiro">Financeiro</TabsTrigger><TabsTrigger value="assistente">WhatsApp</TabsTrigger></TabsList>

        <TabsContent value="hoje">
          {todayQ.isPending ? <p className="text-muted-foreground">Carregando</p>
            : todayQ.isError && !todayQ.data ? <p role="alert" className="text-destructive">Não foi possível ler a agenda. Tentando de novo.</p>
            : !list.length ? <p className="py-8 text-muted-foreground">Nenhum atendimento marcado para hoje.</p>
            : <ul className="divide-y divide-border border-y border-border">{list.map((b) => <BookingRow key={b.id} b={b} now={now} busy={busy} onMark={mark} />)}</ul>}
        </TabsContent>

        <TabsContent value="agenda" className="space-y-5">
          <div className="flex items-center gap-2">
            <Button variant="outline" size="icon" aria-label="Semana anterior" onClick={() => moveWeek(-7)}><ChevronLeft size={18} /></Button>
            <div className="flex flex-1 gap-2 overflow-x-auto pb-1" role="group" aria-label="Dia">
              {[0, 1, 2, 3, 4, 5].map((n) => addDays(week, n)).map((d) => {
                const count = (weekQ.data ?? []).filter((b) => todaySP(new Date(b.scheduled_at)) === d).length;
                return <Button key={d} variant={d === day ? "default" : "outline"} aria-pressed={d === day} onClick={() => setDay(d)} className="shrink-0">{dayLabel(d)}{count > 0 && ` (${count})`}</Button>;
              })}
            </div>
            <Button variant="outline" size="icon" aria-label="Próxima semana" onClick={() => moveWeek(7)}><ChevronRight size={18} /></Button>
          </div>

          {weekQ.isError && !weekQ.data && <p role="alert" className="text-destructive">Não foi possível ler a agenda.</p>}
          {dayBookings.length > 0 && <ul className="divide-y divide-border border-y border-border">{dayBookings.map((b) => <BookingRow key={b.id} b={b} now={now} busy={busy} onMark={mark} />)}</ul>}

          {closed ? <p className="font-semibold text-primary">Clínica em recesso neste dia.</p> : !times.length ? <p className="text-muted-foreground">Sem agendamento online neste dia.</p> : (
            <div className="space-y-3">
              <h2 className="text-lg font-bold text-foreground">Horários online</h2>
              <div className="flex flex-wrap gap-2">
                {times.map((h) => {
                  const at = slotIso(day, h);
                  const off = blocksQ.data?.includes(at) ?? false;
                  return (
                    <Button key={h} variant="outline" disabled={busy || !blocksQ.isSuccess || new Date(at).getTime() < now} aria-pressed={off} onClick={() => block(at, !off)}
                      className={cn("gap-2 tabular-nums", off && "bg-muted text-muted-foreground line-through")}>
                      {off ? <Lock size={16} /> : <LockOpen size={16} />} {h}
                    </Button>
                  );
                })}
              </div>
              <p className="text-sm text-muted-foreground">Toque para fechar ou abrir um horário a novos pacientes. Quem já marcou continua na agenda.</p>
            </div>
          )}
        </TabsContent>
        <TabsContent value="financeiro"><ClinicFinance clinicId={clinic.id} /></TabsContent>
        <TabsContent value="assistente"><ClinicAgentPanel clinicId={clinic.id} /></TabsContent>
      </Tabs>
      <ClinicBrisa clinicId={clinic.id} clinicName={clinic.name} agentName={agentQ.data?.agent_name} />
    </>
  );
}

export default function ClinicaPainel() {
  useLightPage();
  const { user } = useAccount();
  const [picked, setPicked] = useState("");
  useEffect(() => { document.title = "Painel da clínica | Planta y Raiz"; }, []);

  const q = useQuery({
    queryKey: ["my-clinics", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data, error } = await db.from("clinic_members")
        .select("partner_clinics(id, name, slug, unit_label, slot_hours, exam_times, exam_times_saturday, closed_from, closed_until)").eq("user_id", user!.id);
      if (error) throw error;
      return (data as any[]).map((r) => r.partner_clinics).filter(Boolean) as Clinic[];
    },
  });
  const pending = useQuery({
    queryKey: ["my-clinic-application", user?.id],
    enabled: Boolean(user) && q.isSuccess && !q.data?.length,
    queryFn: async () => {
      const { data, error } = await db.rpc("my_clinic_application");
      if (error) throw error;
      return ((data ?? [])[0] ?? null) as { name: string; kyc_status: string } | null;
    },
  });
  const clinic = q.data?.find((c) => c.id === picked) ?? q.data?.[0];

  return (
    <div className="min-h-dvh bg-background">
      <Navbar />
      <div className="pt-16 md:pt-[72px]"><div className="container mx-auto max-w-6xl space-y-8 px-4 pb-40 pt-8">
        {q.data && q.data.length > 1 && (
          <div className="flex flex-wrap gap-2">{q.data.map((c) => <Button key={c.id} size="sm" variant={c.id === clinic?.id ? "default" : "outline"} onClick={() => setPicked(c.id)}>{c.name}</Button>)}</div>
        )}
        {clinic ? <Dashboard key={clinic.id} clinic={clinic} /> : (
          <div className="space-y-3 py-16 text-center">
            <h1 className="text-2xl font-black text-foreground">{q.isPending ? "Carregando o painel" : q.isError ? "O painel não respondeu" : "Esta conta não tem clínica vinculada"}</h1>
            {q.isError && <Button onClick={() => void q.refetch()}>Tentar de novo</Button>}
            {q.isSuccess && (pending.data ? (
              <p className="mx-auto max-w-lg text-lg text-muted-foreground"><strong className="text-foreground">{pending.data.name}</strong>: {APPLICATION[pending.data.kyc_status] ?? APPLICATION.pending_kyc}</p>
            ) : (
              <>
                <p className="text-muted-foreground">Se você trabalha em uma clínica parceira, peça à equipe para liberar o seu acesso.</p>
                <Button asChild className="h-12 px-7 font-bold"><Link to="/presencial?cadastro=clinica">Cadastrar minha clínica</Link></Button>
              </>
            ))}
          </div>
        )}
      </div></div>
    </div>
  );
}
