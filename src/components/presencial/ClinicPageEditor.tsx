import { useState, type ChangeEvent } from "react";
import { ArrowUp, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ClinicContact, ClinicImage, ClinicPageContent, ClinicService } from "@/data/partner-clinics";
import { supabase } from "@/integrations/supabase/client";
import { toWebpSizes } from "@/lib/image-webp";

const lines = (v: string) => v.split("\n").map((x) => x.trim()).filter(Boolean);
const hhmm = (v: unknown) => (Array.isArray(v) ? v.map((t) => String(t).slice(0, 5)).join(", ") : "");
/** "8:30, 9:00" vira ["08:30", "09:00"]; null se algum horário não existir. */
export function parseTimes(v: string): string[] | null {
  const list = v.split(/[,;\s]+/).filter(Boolean).map((t) => t.replace(/^(\d):/, "0$1:"));
  return list.every((t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)) ? [...new Set(list)].sort() : null;
}

export interface ClinicPageDraft { page: ClinicPageContent; public_contact: ClinicContact; exam_times: string; exam_times_saturday: string }
export const pageDraft = (row: any): ClinicPageDraft => ({
  page: row.page && typeof row.page === "object" ? row.page : {}, public_contact: row.public_contact ?? {},
  exam_times: hhmm(row.exam_times), exam_times_saturday: hhmm(row.exam_times_saturday),
});

/** Campos prontos para gravar, sem linhas vazias; erro em português se algo não serve. */
export function pageToSave(d: ClinicPageDraft): { error: string } | { values: Record<string, unknown> } {
  const week = parseTimes(d.exam_times), saturday = parseTimes(d.exam_times_saturday);
  if (!week || !saturday) return { error: "Escreva os horários dos exames assim: 08:30, 09:00, 10:00." };
  const p = d.page;
  return {
    values: {
      page: { ...p, highlights: (p.highlights ?? []).map((x) => x.trim()).filter(Boolean), faq: (p.faq ?? []).filter((x) => x.q.trim() && x.a.trim()), units: (p.units ?? []).filter((x) => x.name.trim() && x.address.trim()) },
      public_contact: d.public_contact, exam_times: week.length ? week : null, exam_times_saturday: saturday,
    },
  };
}

interface Props {
  clinicId: string;
  draft: ClinicPageDraft;
  onDraft: (d: ClinicPageDraft) => void;
  services: ClinicService[];
  onService: (i: number, patch: Partial<ClinicService>) => void;
}

/** Tudo o que aparece na página pública da clínica (modelo de src/pages/PresencialClinica.tsx). */
export function ClinicPageEditor({ clinicId, draft, onDraft, services, onService }: Props) {
  const [busy, setBusy] = useState(false);
  const { page } = draft;
  const setPage = (patch: Partial<ClinicPageContent>) => onDraft({ ...draft, page: { ...page, ...patch } });
  const contact = (k: keyof ClinicContact, v: string) => onDraft({ ...draft, public_contact: { ...draft.public_contact, [k]: v } });

  const upload = async (file: File, widths: number[]): Promise<ClinicImage | null> => {
    const sizes = await toWebpSizes(file, widths);
    const id = crypto.randomUUID();
    const urls: { url: string; width: number }[] = [];
    for (const s of sizes) {
      const path = `${clinicId}/${id}-${s.width}.webp`;
      const { error } = await supabase.storage.from("clinic-photos").upload(path, s.blob, { contentType: "image/webp" });
      if (error) throw error;
      urls.push({ url: supabase.storage.from("clinic-photos").getPublicUrl(path).data.publicUrl, width: s.width });
    }
    const big = urls.at(-1);
    return big ? { src: big.url, srcset: urls.map((u) => `${u.url} ${u.width}w`).join(", "), alt: "" } : null;
  };
  const pick = (key: "slides" | "gallery" | "logo") => async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 10 * 1024 * 1024) return void toast.error("Use foto JPG, PNG ou WebP de até 10 MB.");
    setBusy(true);
    try {
      const image = await upload(file, key === "logo" ? [400] : [480, 960, 1600]);
      if (image) setPage(key === "logo" ? { logo: { ...image, alt: "Logotipo da clínica" } } : { [key]: [...(page[key] ?? []), image] });
    } catch {
      toast.error("Não foi possível enviar a foto.");
    } finally {
      setBusy(false);
    }
  };

  const images = (key: "slides" | "gallery", title: string) => {
    const list = page[key] ?? [];
    const save = (next: ClinicImage[]) => setPage({ [key]: next });
    return (
      <div className="space-y-3">
        <h4 className="font-semibold text-foreground">{title}</h4>
        {list.map((img, i) => (
          <div key={img.src} className="flex items-center gap-3">
            <img src={img.src} alt="" className="h-16 w-24 shrink-0 rounded-lg object-cover" />
            <Input aria-label="O que aparece na foto" placeholder="O que aparece na foto" value={img.alt} onChange={(e) => save(list.map((x, n) => (n === i ? { ...x, alt: e.target.value } : x)))} />
            <Button type="button" variant="ghost" size="icon" aria-label="Mover para cima" disabled={!i} onClick={() => save(list.map((x, n) => (n === i - 1 ? list[i] : n === i ? list[i - 1] : x)))}><ArrowUp size={16} /></Button>
            <Button type="button" variant="ghost" size="icon" aria-label="Tirar da página" onClick={() => save(list.filter((_, n) => n !== i))}><Trash2 size={16} /></Button>
          </div>
        ))}
        <Input type="file" aria-label={`Adicionar: ${title}`} accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={(e) => void pick(key)(e)} />
      </div>
    );
  };

  const field = (id: string, label: string, value: string | undefined, onChange: (v: string) => void, placeholder?: string) => (
    <div className="space-y-1.5"><Label htmlFor={`cp-${id}`}>{label}</Label><Input id={`cp-${id}`} value={value ?? ""} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} /></div>
  );
  const area = (id: string, label: string, value: string[] | undefined, onChange: (v: string[]) => void) => (
    <div className="space-y-1.5"><Label htmlFor={`cp-${id}`}>{label}</Label><Textarea id={`cp-${id}`} rows={4} defaultValue={(value ?? []).join("\n")} onBlur={(e) => onChange(lines(e.target.value))} /></div>
  );
  const program = page.program ?? { title: "", text: "" };

  return (
    <div className="space-y-6 border-t border-border pt-5">
      <h3 className="text-lg font-bold text-foreground">Página pública</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        {field("title", "Título grande", page.title, (v) => setPage({ title: v }))}
        {field("badge", "Selo do topo", page.badge, (v) => setPage({ badge: v }))}
        {field("phone", "Telefone", draft.public_contact.phone, (v) => contact("phone", v))}
        {field("whatsapp", "WhatsApp da clínica", draft.public_contact.whatsapp, (v) => contact("whatsapp", v))}
        {field("email", "E-mail", draft.public_contact.email, (v) => contact("email", v))}
        {field("payment", "Forma de pagamento", draft.public_contact.payment, (v) => contact("payment", v))}
        {field("director", "Responsável técnico (nome e CRM)", draft.public_contact.director, (v) => contact("director", v))}
        {field("wa", "Mensagem pronta do WhatsApp", page.whatsapp_text, (v) => setPage({ whatsapp_text: v }))}
        {field("week", "Horários dos exames, segunda a sexta", draft.exam_times, (v) => onDraft({ ...draft, exam_times: v }), "08:30, 09:00, 10:00")}
        {field("sat", "Horários dos exames, sábado", draft.exam_times_saturday, (v) => onDraft({ ...draft, exam_times_saturday: v }), "vazio = fechado")}
        {field("prepnote", "Origem do preparo dos exames", page.prep_note, (v) => setPage({ prep_note: v }))}
        <div className="space-y-1.5"><Label htmlFor="cp-logo">Logotipo{page.logo ? " (já enviado)" : ""}</Label><Input id="cp-logo" type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={(e) => void pick("logo")(e)} /></div>
      </div>
      {area("highlights", "Faixa de confiança (uma frase por linha, até 4)", page.highlights, (v) => setPage({ highlights: v.slice(0, 4) }))}
      {images("slides", "Fotos do carrossel")}
      {images("gallery", "Galeria")}

      <div className="space-y-3">
        <h4 className="font-semibold text-foreground">Cartões e preparo dos exames</h4>
        {services.map((s, i) => s.name && (
          <div key={s.id || i} className="grid gap-2 sm:grid-cols-2">
            {field(`hint-${i}`, `${s.name}: frase do cartão`, s.hint, (v) => onService(i, { hint: v }))}
            {area(`prep-${i}`, `${s.name}: preparo (um item por linha)`, s.prep, (v) => onService(i, { prep: v }))}
          </div>
        ))}
      </div>

      <div className="space-y-3">
        <h4 className="font-semibold text-foreground">Unidades</h4>
        {(page.units ?? []).map((u, i) => {
          const put = (patch: Partial<typeof u>) => setPage({ units: page.units!.map((x, n) => (n === i ? { ...x, ...patch } : x)) });
          return (
            <div key={i} className="grid gap-2 sm:grid-cols-[1fr_2fr_1fr_auto]">
              <Input aria-label="Nome da unidade" placeholder="Nome" value={u.name} onChange={(e) => put({ name: e.target.value })} />
              <Input aria-label="Endereço da unidade" placeholder="Endereço completo" value={u.address} onChange={(e) => put({ address: e.target.value })} />
              <Input aria-label="Observação da unidade" placeholder="Observação" value={u.note ?? ""} onChange={(e) => put({ note: e.target.value })} />
              <Button type="button" variant="ghost" size="icon" aria-label="Remover unidade" onClick={() => setPage({ units: page.units!.filter((_, n) => n !== i) })}><Trash2 size={16} /></Button>
            </div>
          );
        })}
        <Button type="button" variant="outline" size="sm" className="gap-1" onClick={() => setPage({ units: [...(page.units ?? []), { name: "", address: "" }] })}><Plus size={14} /> Adicionar unidade</Button>
      </div>

      <div className="space-y-3">
        <h4 className="font-semibold text-foreground">Programa em destaque (opcional)</h4>
        {field("pt", "Título", program.title, (v) => setPage({ program: { ...program, title: v } }))}
        {field("px", "Texto", program.text, (v) => setPage({ program: { ...program, text: v } }))}
        {area("pi", "Indicado para (um por linha)", program.items, (v) => setPage({ program: { ...program, items: v } }))}
        {field("pn", "Observação e valor", program.note, (v) => setPage({ program: { ...program, note: v } }))}
      </div>

      <div className="space-y-3">
        <h4 className="font-semibold text-foreground">Perguntas frequentes</h4>
        {(page.faq ?? []).map((x, i) => {
          const put = (patch: Partial<typeof x>) => setPage({ faq: page.faq!.map((y, n) => (n === i ? { ...y, ...patch } : y)) });
          return (
            <div key={i} className="grid gap-2 sm:grid-cols-[1fr_2fr_auto]">
              <Input aria-label="Pergunta" placeholder="Pergunta" value={x.q} onChange={(e) => put({ q: e.target.value })} />
              <Textarea aria-label="Resposta" placeholder="Resposta" rows={2} value={x.a} onChange={(e) => put({ a: e.target.value })} />
              <Button type="button" variant="ghost" size="icon" aria-label="Remover pergunta" onClick={() => setPage({ faq: page.faq!.filter((_, n) => n !== i) })}><Trash2 size={16} /></Button>
            </div>
          );
        })}
        <Button type="button" variant="outline" size="sm" className="gap-1" onClick={() => setPage({ faq: [...(page.faq ?? []), { q: "", a: "" }] })}><Plus size={14} /> Adicionar pergunta</Button>
      </div>
    </div>
  );
}
