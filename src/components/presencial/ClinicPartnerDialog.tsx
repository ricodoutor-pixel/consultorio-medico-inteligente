import { useState, type FormEvent } from "react";
import { CheckCircle2, Loader2, MapPin, MessageCircle, MonitorSmartphone, Stethoscope } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { formatCNPJ, validateCNPJ } from "@/lib/validators";
import { BRISA_WHATSAPP } from "@/lib/whatsapp-brisa";

const UFS = "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ");

const SLA = "nossa equipe entrará em contato em menos de 12 horas para apresentação e assinatura do contrato de parceria.";

// A taxa de 7% vale em toda consulta (AGENTS.md); por isso o repasse 70/30 é sempre "após a taxa".
const BENEFITS = [
  { icon: MapPin, title: "Exposição nacional", text: "Pino verde no mapa satélite da Planta y Raiz, com página da unidade, rota até a clínica e pedidos de agendamento." },
  { icon: Stethoscope, title: "Médico prescritor na sua clínica", text: "Levamos médico habilitado, com CRM ativo. Repasse de referência: 70% médico e 30% clínica, após a taxa de 7% da plataforma, definido em contrato." },
  { icon: MonitorSmartphone, title: "Gestão digital completa: R$ 3.500/mês", text: "Instagram, Facebook e Google Perfil da Empresa, com 2 postagens por semana em cada um (arte e texto), página de agendamento e agente de IA no WhatsApp." },
];

const EMPTY = { name: "", cnpj: "", responsible: "", whatsapp: "", city: "", state: "", address: "", specialty: "" };
type Form = typeof EMPTY;

const FIELDS: { key: Exclude<keyof Form, "state">; label: string; min: number; max: number; type?: string; autoComplete?: string }[] = [
  { key: "name", label: "Nome da clínica", min: 3, max: 120, autoComplete: "organization" },
  { key: "cnpj", label: "CNPJ", min: 14, max: 18 },
  { key: "responsible", label: "Responsável (médico ou diretor)", min: 3, max: 120, autoComplete: "name" },
  { key: "whatsapp", label: "WhatsApp com DDD", min: 10, max: 20, type: "tel", autoComplete: "tel" },
  { key: "address", label: "Endereço completo", min: 8, max: 240, autoComplete: "street-address" },
  { key: "specialty", label: "Especialidade principal", min: 3, max: 120 },
  { key: "city", label: "Cidade", min: 2, max: 80, autoComplete: "address-level2" },
];

export function ClinicPartnerDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const [form, setForm] = useState<Form>(EMPTY);
  const [status, setStatus] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  const [offerWhatsApp, setOfferWhatsApp] = useState(false);

  const set = (k: keyof Form, v: string) => setForm((f) => ({ ...f, [k]: k === "cnpj" ? formatCNPJ(v) : v }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (status === "sending") return;
    setOfferWhatsApp(false);
    if (!validateCNPJ(form.cnpj)) return setError("Confira o CNPJ: o número não é válido.");
    const phone = form.whatsapp.replace(/\D/g, "");
    if (phone.length < 10 || phone.length > 13) return setError("Confira o WhatsApp: inclua o DDD.");
    setError(null);
    setStatus("sending");
    const { data, error: rpcError } = await supabase.rpc("submit_partner_clinic" as any, {
      _name: form.name, _cnpj: form.cnpj, _responsible: form.responsible, _whatsapp: phone,
      _city: form.city, _state: form.state, _address: form.address, _specialty: form.specialty,
    } as any);
    if (rpcError || !data) {
      setStatus("idle");
      setError("Não conseguimos salvar o cadastro agora. Envie pelo WhatsApp que a equipe continua com você.");
      setOfferWhatsApp(true);
      return;
    }
    setForm(EMPTY);
    setStatus("done");
  };

  const whatsappLink = `https://wa.me/${BRISA_WHATSAPP}?text=${encodeURIComponent(
    `Olá! Quero cadastrar minha clínica na rede presencial da Planta y Raiz.\nClínica: ${form.name}\nCNPJ: ${form.cnpj}\nResponsável: ${form.responsible}\nEndereço: ${form.address}, ${form.city}/${form.state}\nEspecialidade: ${form.specialty}`,
  )}`;

  const toggle = (o: boolean) => {
    onOpenChange(o);
    if (o) return;
    setError(null);
    setOfferWhatsApp(false);
    if (status === "done") setStatus("idle");
  };

  return (
    <Dialog open={open} onOpenChange={toggle}>
      <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-2xl font-black">Cadastre sua clínica</DialogTitle>
          <DialogDescription>Faça parte da rede presencial da Planta y Raiz em todo o Brasil.</DialogDescription>
        </DialogHeader>

        {status === "done" ? (
          <div className="space-y-4 py-6 text-center" role="status">
            <CheckCircle2 size={48} className="mx-auto text-primary" />
            <p className="text-lg font-bold text-foreground">Cadastro recebido</p>
            <p className="text-muted-foreground">Agora {SLA}</p>
            <Button onClick={() => toggle(false)}>Voltar ao mapa</Button>
          </div>
        ) : (
          <>
            <ul className="space-y-4">
              {BENEFITS.map((b) => (
                <li key={b.title} className="flex gap-3">
                  <b.icon size={20} className="mt-0.5 shrink-0 text-primary" />
                  <div>
                    <p className="font-bold text-foreground">{b.title}</p>
                    <p className="text-sm text-muted-foreground">{b.text}</p>
                  </div>
                </li>
              ))}
            </ul>
            <p className="rounded-lg border border-primary/30 bg-primary/10 p-3 text-sm font-semibold text-foreground">Após o cadastro, {SLA}</p>
            <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
              {FIELDS.map((f) => (
                <div key={f.key} className="space-y-1.5">
                  <Label htmlFor={`clinic-${f.key}`}>{f.label}</Label>
                  <Input
                    id={`clinic-${f.key}`} required minLength={f.min} maxLength={f.max} type={f.type ?? "text"} autoComplete={f.autoComplete}
                    inputMode={f.key === "cnpj" ? "numeric" : undefined} value={form[f.key]} onChange={(e) => set(f.key, e.target.value)}
                    className="text-base md:text-sm"
                  />
                </div>
              ))}
              <div className="space-y-1.5">
                <Label htmlFor="clinic-state">Estado</Label>
                <select
                  id="clinic-state" required value={form.state} onChange={(e) => set("state", e.target.value)}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:text-sm"
                >
                  <option value="">Selecione</option>
                  {UFS.map((uf) => <option key={uf} value={uf}>{uf}</option>)}
                </select>
              </div>
              <div className="space-y-3 sm:col-span-2">
                {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
                {offerWhatsApp && (
                  <Button asChild variant="outline" className="w-full gap-2">
                    <a href={whatsappLink} target="_blank" rel="noopener noreferrer"><MessageCircle size={16} /> Enviar pelo WhatsApp</a>
                  </Button>
                )}
                <Button type="submit" disabled={status === "sending"} className="h-12 w-full font-black">
                  {status === "sending" ? <Loader2 className="animate-spin" size={18} aria-label="Enviando" /> : "Enviar cadastro"}
                </Button>
                <p className="text-xs text-muted-foreground">Usamos estes dados só para o contato comercial da parceria. O cadastro passa por análise antes de aparecer no mapa.</p>
              </div>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
