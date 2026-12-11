import { useState, type ChangeEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ImagePlus, Loader2, MapPin, MessageCircle, Plus, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Navbar } from "@/components/Navbar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { ClinicPageEditor, pageDraft, pageToSave } from "@/components/presencial/ClinicPageEditor";
import type { ClinicService } from "@/data/partner-clinics";
import { supabase } from "@/integrations/supabase/client";
import { geocodeBrazil, slugify } from "@/lib/clinic-route";
import { formatBRL } from "@/lib/pricing";

const db = supabase as any;

const BOOKING_STATUS: Record<string, string> = {
  pending_payment: "Aguardando Pix",
  reserved: "Reserva sem pagamento",
  paid: "Pago",
  done: "Realizado",
  cancelled: "Cancelado",
  refunded: "Devolvido",
  paid_conflict: "Pago com horário ocupado",
};
const PAID = ["paid", "done", "paid_conflict"];

const when = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
const waLink = (p: string) => `https://wa.me/${p.length <= 11 ? `55${p}` : p}`;

function Bookings() {
  const cache = useQueryClient();
  const [filter, setFilter] = useState("abertos");
  const [busy, setBusy] = useState("");
  const q = useQuery({
    queryKey: ["admin-clinic-bookings"],
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await db.from("clinic_bookings")
        .select("id, code, patient_name, patient_whatsapp, service_name, kind, amount, scheduled_at, status, payment_id, paid_at, created_at, partner_clinics(name)")
        .order("scheduled_at", { ascending: false }).limit(500);
      if (error) throw error;
      return data as any[];
    },
  });

  const setStatus = async (id: string, status: string) => {
    setBusy(id);
    const { error } = await db.from("clinic_bookings").update({ status }).eq("id", id);
    setBusy("");
    if (error) toast.error("Não foi possível atualizar o agendamento.");
    else { toast.success("Agendamento atualizado."); void cache.invalidateQueries({ queryKey: ["admin-clinic-bookings"] }); }
  };

  if (q.isPending) return <p className="text-muted-foreground">Carregando agendamentos</p>;
  if (q.isError) return <p role="alert" className="text-destructive">Não foi possível ler os agendamentos. Confira se a migração da rede presencial foi aplicada.</p>;

  const open = ["pending_payment", "reserved", "paid", "paid_conflict"];
  const rows = q.data.filter((b) => filter === "todos" || (filter === "abertos" ? open.includes(b.status) : PAID.includes(b.status)));
  const received = q.data.filter((b) => b.paid_at && PAID.includes(b.status)).reduce((s, b) => s + Number(b.amount), 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted-foreground">Recebido nos últimos 500 agendamentos: <strong className="text-foreground">{formatBRL(received)}</strong></p>
        <div className="flex gap-2">
          {[["abertos", "Em aberto"], ["pagos", "Pagos"], ["todos", "Todos"]].map(([k, l]) => (
            <Button key={k} size="sm" variant={filter === k ? "default" : "outline"} aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</Button>
          ))}
        </div>
      </div>
      {!rows.length ? <p className="text-muted-foreground">Nenhum agendamento aqui ainda.</p> : (
        <ul className="divide-y divide-border border-y border-border">
          {rows.map((b) => (
            <li key={b.id} className="flex flex-col gap-3 py-4 md:flex-row md:items-center md:justify-between">
              <div className="min-w-0 space-y-1">
                <p className="flex flex-wrap items-center gap-2 font-bold text-foreground">
                  {when(b.scheduled_at)} · {b.patient_name}
                  <Badge variant={b.status === "paid_conflict" ? "destructive" : PAID.includes(b.status) ? "default" : "outline"}>{BOOKING_STATUS[b.status] ?? b.status}</Badge>
                </p>
                <p className="text-sm text-muted-foreground">{b.service_name} · {formatBRL(Number(b.amount))} · {b.partner_clinics?.name}</p>
                <p className="text-sm text-muted-foreground">
                  Código {b.code}{b.payment_id && ` · Mercado Pago ${b.payment_id}`}{b.paid_at && ` · pago em ${when(b.paid_at)}`}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                <Button size="sm" variant="outline" asChild className="gap-1"><a href={waLink(b.patient_whatsapp)} target="_blank" rel="noopener noreferrer"><MessageCircle size={14} /> Paciente</a></Button>
                {["paid", "reserved"].includes(b.status) && <Button size="sm" variant="outline" disabled={busy === b.id} onClick={() => void setStatus(b.id, "done")}>Realizado</Button>}
                {b.status === "reserved" && <Button size="sm" variant="ghost" disabled={busy === b.id} onClick={() => void setStatus(b.id, "cancelled")}>Cancelar</Button>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const TEXT_FIELDS: [string, string][] = [
  ["name", "Nome"], ["slug", "Endereço da página (/presencial/...)"], ["specialty", "Especialidade"], ["address", "Rua e número"],
  ["neighborhood", "Bairro"], ["city", "Cidade"], ["state", "UF"], ["zip_code", "CEP"], ["landmark", "Ponto de referência"],
  ["opening_hours", "Funcionamento da clínica"], ["consultation_hours", "Horário de atendimento"],
  ["doctor_name", "Nome do médico"], ["doctor_crm", "CRM do médico (com UF)"], ["doctor_areas", "Áreas de atuação do médico"],
];

function ClinicEditor({ row, onClose }: { row: any; onClose: () => void }) {
  const cache = useQueryClient();
  const [c, setC] = useState<any>(() => ({
    ...row,
    slug: String(row.slug).startsWith("clinica-") ? slugify(`${row.name} ${row.city ?? ""}`) : row.slug,
    services: Array.isArray(row.services) ? row.services : [],
    photos: row.photos ?? [],
  }));
  const [draft, setDraft] = useState(() => pageDraft(row));
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const contact = Array.isArray(row.partner_clinic_contacts) ? row.partner_clinic_contacts[0] : row.partner_clinic_contacts;

  const set = (k: string, v: unknown) => setC((p: any) => ({ ...p, [k]: v }));
  const setService = (i: number, patch: Partial<ClinicService>) =>
    set("services", c.services.map((s: ClinicService, n: number) => (n === i ? { ...s, ...patch } : s)));

  const locate = async () => {
    setBusy(true);
    try {
      const p = await geocodeBrazil([c.address, c.city, c.state].filter(Boolean).join(", "));
      if (p) { set("latitude", p.lat); set("longitude", p.lng); toast.success("Ponto encontrado. Confira no mapa antes de publicar."); }
      else toast.error("Endereço não encontrado. Preencha latitude e longitude.");
    } catch {
      toast.error("A busca de endereço não respondeu.");
    } finally {
      setBusy(false);
    }
  };

  const upload = async (e: ChangeEvent<HTMLInputElement>, key: "photos" | "doctor_photo") => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) return void toast.error("Use foto JPG, PNG ou WebP de até 5 MB.");
    setBusy(true);
    const path = `${row.id}/${crypto.randomUUID()}.${file.type.split("/")[1]}`;
    const { error } = await supabase.storage.from("clinic-photos").upload(path, file, { contentType: file.type });
    setBusy(false);
    if (error) return void toast.error("Não foi possível enviar a foto.");
    const url = supabase.storage.from("clinic-photos").getPublicUrl(path).data.publicUrl;
    if (key === "photos") setC((p: any) => ({ ...p, photos: [...p.photos, url] }));
    else set(key, url);
  };

  const save = async (status: string) => {
    const doctor_name = c.doctor_name?.trim() || null;
    const doctor_crm = c.doctor_crm?.trim() || null;
    if (status === "active" && (!Number.isFinite(c.latitude) || !Number.isFinite(c.longitude))) return void toast.error("Localize a clínica no mapa antes de publicar.");
    if (!/^[a-z0-9-]{3,60}$/.test(c.slug)) return void toast.error("Use só letras minúsculas, números e hífen no endereço da página.");
    const extra = pageToSave(draft);
    if ("error" in extra) return void toast.error(extra.error);
    const used = new Set<string>();
    const services = c.services.filter((s: ClinicService) => s.name?.trim()).map((s: ClinicService) => {
      const base = s.id || slugify(s.name) || "servico";
      let id = base;
      for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
      used.add(id);
      return { id, name: s.name.trim(), ...(s.prep?.length ? { prep: s.prep } : {}), ...(s.hint?.trim() ? { hint: s.hint.trim() } : {}), ...(Number(s.price) > 0 ? { price: Number(s.price) } : {}), ...(s.kind ? { kind: s.kind } : {}), ...(s.from ? { from: s.from } : {}), ...(s.about ? { about: s.about } : {}), ...(s.prebook ? { prebook: true } : {}) };
    });
    const text = Object.fromEntries(TEXT_FIELDS.map(([k]) => [k, String(c[k] ?? "").trim() || null]));
    setBusy(true);
    const { data, error } = await db.from("partner_clinics").update({
      ...extra.values, ...text, name: text.name ?? row.name, slug: c.slug, doctor_name, doctor_crm, services, status,
      description: c.description?.trim() || null, photos: c.photos, doctor_photo: c.doctor_photo || null,
      latitude: Number.isFinite(c.latitude) ? c.latitude : null, longitude: Number.isFinite(c.longitude) ? c.longitude : null,
      closed_from: c.closed_from || null, closed_until: c.closed_until || null,
    }).eq("id", row.id).select("id");
    setBusy(false);
    if (error || !data?.length) return void toast.error(error?.code === "23505" ? "Já existe uma página com esse endereço." : "Não foi possível salvar.");
    toast.success(status === "active" ? "Clínica publicada no mapa." : "Clínica salva.");
    void cache.invalidateQueries({ queryKey: ["admin-partner-clinics"] });
    void cache.invalidateQueries({ queryKey: ["partner-clinics"] });
    onClose();
  };

  const linkLogin = async () => {
    const { data, error } = await db.rpc("admin_link_clinic_member", { _clinic: row.id, _email: email });
    if (error || !data) return void toast.error(error ? "Não foi possível liberar o acesso." : "Esse e-mail ainda não tem cadastro no site.");
    setEmail("");
    toast.success("Acesso ao painel da clínica liberado.");
  };

  const id = (k: string) => `clinic-edit-${k}`;
  return (
    <div className="space-y-6">
      <Button variant="ghost" onClick={onClose} className="gap-2"><ArrowLeft size={16} /> Voltar às clínicas</Button>
      {contact && (
        <p className="rounded-lg border border-border bg-muted/20 p-3 text-sm text-muted-foreground">
          Responsável: <strong className="text-foreground">{contact.responsible_name}</strong> · CNPJ {contact.cnpj} ·{" "}
          <a href={waLink(contact.whatsapp)} target="_blank" rel="noopener noreferrer" className="text-primary underline">WhatsApp {contact.whatsapp}</a>
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        {TEXT_FIELDS.map(([k, label]) => (
          <div key={k} className="space-y-1.5"><Label htmlFor={id(k)}>{label}</Label><Input id={id(k)} value={c[k] ?? ""} onChange={(e) => set(k, e.target.value)} /></div>
        ))}
        <div className="space-y-1.5 sm:col-span-2"><Label htmlFor={id("description")}>Apresentação da clínica</Label><Textarea id={id("description")} value={c.description ?? ""} onChange={(e) => set("description", e.target.value)} /></div>
        {[["latitude", "Latitude"], ["longitude", "Longitude"]].map(([k, label]) => (
          <div key={k} className="space-y-1.5"><Label htmlFor={id(k)}>{label}</Label><Input id={id(k)} type="number" step="any" value={c[k] ?? ""} onChange={(e) => set(k, e.target.value === "" ? null : Number(e.target.value))} /></div>
        ))}
        <Button variant="outline" disabled={busy} onClick={() => void locate()} className="gap-2 sm:col-span-2"><MapPin size={16} /> Localizar pelo endereço</Button>
        {[["closed_from", "Recesso: primeiro dia fechado"], ["closed_until", "Recesso: último dia fechado"]].map(([k, label]) => (
          <div key={k} className="space-y-1.5"><Label htmlFor={id(k)}>{label}</Label><Input id={id(k)} type="date" value={c[k] ?? ""} onChange={(e) => set(k, e.target.value)} /></div>
        ))}
      </div>

      <div className="space-y-3">
        <h3 className="font-bold text-foreground">Serviços e valores</h3>
        {c.services.map((s: ClinicService, i: number) => (
          <div key={i} className="grid gap-2 sm:grid-cols-[1fr_7rem_10rem_10rem_auto]">
            <Input aria-label="Serviço" placeholder="Serviço" value={s.name ?? ""} onChange={(e) => setService(i, { name: e.target.value })} />
            <Input aria-label="Valor em reais" placeholder="Valor" type="number" min={0} step="0.01" value={s.price ?? ""} onChange={(e) => setService(i, { price: e.target.value === "" ? null : Number(e.target.value) })} />
            <select aria-label="Tipo" value={s.kind ?? ""} onChange={(e) => setService(i, { kind: (e.target.value || undefined) as ClinicService["kind"] })} className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground">
              <option value="">Só informar</option><option value="exame">Exame</option><option value="consulta">Consulta</option>
            </select>
            <Input aria-label="Atende a partir de" type="date" value={s.from ?? ""} onChange={(e) => setService(i, { from: e.target.value })} />
            <Button variant="ghost" size="icon" aria-label={`Remover ${s.name}`} onClick={() => set("services", c.services.filter((_: unknown, n: number) => n !== i))}><Trash2 size={16} /></Button>
          </div>
        ))}
        <Button variant="outline" size="sm" className="gap-1" onClick={() => set("services", [...c.services, { id: "", name: "" }])}><Plus size={14} /> Adicionar serviço</Button>
      </div>

      <div className="space-y-3">
        <h3 className="font-bold text-foreground">Fotos</h3>
        <div className="flex flex-wrap gap-3">
          {c.photos.map((p: string) => (
            <div key={p} className="space-y-1">
              <img src={p} alt="" className="h-24 w-32 rounded-lg object-cover" />
              <Button variant="ghost" size="sm" onClick={() => set("photos", c.photos.filter((x: string) => x !== p))}>Remover</Button>
            </div>
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5"><Label htmlFor={id("photo")} className="flex items-center gap-1"><ImagePlus size={14} /> Adicionar foto da clínica</Label><Input id={id("photo")} type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={(e) => void upload(e, "photos")} /></div>
          <div className="space-y-1.5"><Label htmlFor={id("docphoto")}>Foto do médico{c.doctor_photo ? " (já enviada)" : ""}</Label><Input id={id("docphoto")} type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={(e) => void upload(e, "doctor_photo")} /></div>
        </div>
      </div>

      <ClinicPageEditor clinicId={row.id} draft={draft} onDraft={setDraft} services={c.services} onService={setService} />

      <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void linkLogin(); }}>
        <Label htmlFor={id("login")}>Dar acesso ao painel da clínica (e-mail já cadastrado no site)</Label>
        <div className="flex gap-2"><Input id={id("login")} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /><Button type="submit" variant="outline">Liberar</Button></div>
      </form>

      <div className="flex flex-wrap gap-3 border-t border-border pt-5">
        {row.kyc_status && row.kyc_status !== "approved" && <p className="w-full text-sm text-muted-foreground">Para publicar no mapa, aprove a clínica em <Link to="/admin/kyc-clinicas" className="text-primary underline">KYC Clínicas</Link>.</p>}
        {(!row.kyc_status || row.kyc_status === "approved") && <Button disabled={busy} onClick={() => void save("active")} className="font-black">{busy ? <Loader2 className="animate-spin" size={16} /> : row.status === "active" ? "Salvar" : "Publicar no mapa"}</Button>}
        {row.status !== "active" && <Button variant="outline" disabled={busy} onClick={() => void save(row.status)}>Salvar sem publicar</Button>}
        {row.status === "active" && <Button variant="outline" disabled={busy} onClick={() => void save("inactive")}>Tirar do mapa</Button>}
      </div>
    </div>
  );
}

const CLINIC_STATUS: Record<string, string> = { active: "No mapa", pending_approval: "Aguardando aprovação", inactive: "Fora do mapa" };

function Clinics() {
  const [editing, setEditing] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ["admin-partner-clinics"],
    queryFn: async () => {
      const { data, error } = await db.from("partner_clinics").select("*, partner_clinic_contacts(cnpj, responsible_name, whatsapp)").order("created_at", { ascending: false });
      if (error) throw error;
      return data as any[];
    },
  });
  if (q.isPending) return <p className="text-muted-foreground">Carregando clínicas</p>;
  if (q.isError) return <p role="alert" className="text-destructive">Não foi possível ler as clínicas. Confira se a migração da rede presencial foi aplicada.</p>;
  const row = q.data.find((c) => c.id === editing);
  if (row) return <ClinicEditor key={row.id} row={row} onClose={() => setEditing(null)} />;
  return !q.data.length ? <p className="text-muted-foreground">Nenhuma clínica cadastrada ainda.</p> : (
    <ul className="divide-y divide-border border-y border-border">
      {q.data.map((c) => (
        <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
          <div>
            <p className="flex flex-wrap items-center gap-2 font-bold text-foreground">{c.name}<Badge variant={c.status === "active" ? "default" : "outline"}>{CLINIC_STATUS[c.status]}</Badge></p>
            <p className="text-sm text-muted-foreground">{c.specialty} · {c.city}/{c.state}</p>
          </div>
          <div className="flex gap-2">
            {c.status === "active" && <Button size="sm" variant="ghost" asChild><Link to={`/presencial/${c.slug}`}>Ver página</Link></Button>}
            <Button size="sm" variant="outline" onClick={() => setEditing(c.id)}>{c.status === "pending_approval" ? "Analisar" : "Editar"}</Button>
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function AdminRedePresencial() {
  return (
    <div className="min-h-dvh bg-background">
      <Navbar />
      <section className="container mx-auto max-w-5xl space-y-6 px-4 pb-24 pt-24">
        <Link to="/admin" className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground"><ArrowLeft size={16} /> Painel</Link>
        <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-3xl font-black text-foreground">Rede presencial</h1><Button asChild variant="outline"><Link to="/admin/kyc-clinicas">KYC Clínicas</Link></Button></div>
        <Tabs defaultValue="agendamentos" className="space-y-6">
          <TabsList><TabsTrigger value="agendamentos">Agendamentos e pagamentos</TabsTrigger><TabsTrigger value="clinicas">Clínicas</TabsTrigger></TabsList>
          <TabsContent value="agendamentos"><Bookings /></TabsContent>
          <TabsContent value="clinicas"><Clinics /></TabsContent>
        </Tabs>
      </section>
    </div>
  );
}
