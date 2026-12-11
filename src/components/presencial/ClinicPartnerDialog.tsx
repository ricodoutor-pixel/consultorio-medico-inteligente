import { useState, type FormEvent } from "react";
import { CheckCircle2, Loader2, MapPin, MessageCircle, Stethoscope } from "lucide-react";
import { ContractAccept } from "@/components/presencial/ContractAccept";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useB2bContract } from "@/lib/b2b-contract";
import { UFS } from "@/lib/clinic-route";
import { formatCNPJ, validateCNPJ } from "@/lib/validators";
import { BRISA_WHATSAPP } from "@/lib/whatsapp-brisa";

const STEPS = [
  { title: "Cadastro", text: "Você preenche os dados e aceita o contrato." },
  { title: "Análise do administrador", text: "Em até 12 horas entramos em contato para conferir os documentos." },
  { title: "Contrato em vigor", text: "Contrato entre empresas (B2B), sem vínculo empregatício. Vale por 90 dias a partir da aprovação e só renova se as duas partes concordarem." },
  { title: "Clínica no mapa", text: "Assim que o cadastro é aprovado, sua página e sua agenda abrem aos pacientes." },
];
const SELECT = "h-10 w-full rounded-md border border-input bg-background px-3 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:text-sm";

const BENEFITS = [
  { icon: MapPin, title: "Sua clínica no mapa do Brasil", text: "Ponto no mapa da Planta y Raiz, página da unidade, rota até a clínica e agendamento online." },
  { icon: Stethoscope, title: "Médico prescritor sob demanda", text: "Se a sua clínica não tem, enviamos um médico 1 ou 2 vezes por semana, quando a agenda mínima estiver formada. Cada consulta paga é dividida em 60% médico, 20% clínica e 20% Planta y Raíz. Nos exames: 60% para a clínica, 20% para o médico que executar ou laudar o exame e 20% para a Planta y Raíz. Quem apenas solicita o exame não recebe." },
];

const EMPTY = { name: "", cnpj: "", responsible: "", role: "", whatsapp: "", email: "", zip_code: "", address: "", specialty: "", city: "", state: "", prescriber: "", weekly_days: "1" };
type Form = typeof EMPTY;

const FIELDS: { key: Exclude<keyof Form, "state" | "prescriber" | "weekly_days">; label: string; min: number; max: number; type?: string; autoComplete?: string }[] = [
  { key: "name", label: "Nome da clínica", min: 3, max: 120, autoComplete: "organization" },
  { key: "cnpj", label: "CNPJ", min: 14, max: 18 },
  { key: "responsible", label: "Nome completo do responsável", min: 5, max: 120, autoComplete: "name" },
  { key: "role", label: "Cargo do responsável", min: 2, max: 60, autoComplete: "organization-title" },
  { key: "whatsapp", label: "WhatsApp com DDD", min: 10, max: 20, type: "tel", autoComplete: "tel" },
  { key: "email", label: "E-mail", min: 5, max: 160, type: "email", autoComplete: "email" },
  { key: "zip_code", label: "CEP", min: 8, max: 9, autoComplete: "postal-code" },
  { key: "address", label: "Endereço com número e bairro", min: 8, max: 240, autoComplete: "street-address" },
  { key: "specialty", label: "Especialidades", min: 3, max: 120 },
  { key: "city", label: "Cidade", min: 2, max: 80, autoComplete: "address-level2" },
];

function Steps({ current }: { current: number }) {
  return (
    <ol className="grid gap-4 rounded-2xl bg-muted p-4 text-left sm:grid-cols-2">
      {STEPS.map((s, i) => (
        <li key={s.title} aria-current={i === current ? "step" : undefined} className="flex gap-3">
          <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold ${i <= current ? "bg-primary text-primary-foreground" : "bg-background text-foreground"}`}>{i + 1}</span>
          <div><p className="font-bold text-foreground">{s.title}</p><p className="text-sm text-muted-foreground">{s.text}</p></div>
        </li>
      ))}
    </ol>
  );
}

export function ClinicPartnerDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const [form, setForm] = useState<Form>(EMPTY);
  const [accepted, setAccepted] = useState(false);
  const [digital, setDigital] = useState(false);
  const [status, setStatus] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  const [offerWhatsApp, setOfferWhatsApp] = useState(false);
  const contractQuery = useB2bContract("clinica", open);
  const contract = contractQuery.data?.contract;

  const fail = (reason: string) => {
    setStatus("idle");
    setError(`${reason} Envie pelo WhatsApp que a equipe continua com você.`);
    setOfferWhatsApp(true);
  };
  const set = (k: keyof Form, v: string) => setForm((f) => ({ ...f, [k]: k === "cnpj" ? formatCNPJ(v) : v }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (status === "sending") return;
    setOfferWhatsApp(false);
    if (!validateCNPJ(form.cnpj)) return setError("Confira o CNPJ: o número não é válido.");
    const phone = form.whatsapp.replace(/\D/g, "");
    if (phone.length < 10 || phone.length > 13) return setError("Confira o WhatsApp: inclua o DDD.");
    if (form.zip_code.replace(/\D/g, "").length !== 8) return setError("Confira o CEP: são 8 números.");
    if (contract && !accepted) return setError("Leia o contrato e marque que aceita.");
    if (!contract && !contractQuery.data?.missing) return fail("Não conseguimos carregar o contrato agora.");
    setError(null);
    setStatus("sending");
    const { data, error: rpcError } = contract ? await supabase.rpc("submit_clinic_application" as any, {
      _data: { ...form, wants_digital: digital, whatsapp: phone, has_own_prescriber: form.prescriber === "sim" }, _version: contract.version, _accepted: accepted,
    } as any) : await supabase.rpc("submit_partner_clinic" as any, {
      _name: form.name, _cnpj: form.cnpj, _responsible: form.responsible, _whatsapp: phone,
      _city: form.city, _state: form.state, _address: `${form.address}, CEP ${form.zip_code}`.slice(0, 240), _specialty: form.specialty,
    } as any);
    if (rpcError || !data) return fail("Não conseguimos salvar o cadastro agora.");
    setForm(EMPTY);
    setAccepted(false);
    setDigital(false);
    setStatus("done");
  };

  const whatsappLink = `https://wa.me/${BRISA_WHATSAPP}?text=${encodeURIComponent(
    `Olá! Quero cadastrar minha clínica na rede presencial da Planta y Raiz.\nClínica: ${form.name}\nCNPJ: ${form.cnpj}\nResponsável: ${form.responsible}\nEndereço: ${form.address}, ${form.city}/${form.state}, CEP ${form.zip_code}\nEspecialidade: ${form.specialty}${digital ? "\nQuero conhecer a gestão digital." : ""}`,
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
          <DialogDescription>Para clínicas de todo o Brasil, com ou sem médico prescritor.</DialogDescription>
        </DialogHeader>

        {status === "done" ? (
          <div className="space-y-4 py-6 text-center" role="status">
            <CheckCircle2 size={48} className="mx-auto text-primary" />
            <p className="text-lg font-bold text-foreground">Cadastro recebido</p>
            <p className="text-muted-foreground">O próximo passo é a análise. Entramos em contato em até 12 horas, pelo WhatsApp ou e-mail informado, para conferir os documentos. A clínica aparece no mapa depois da aprovação.</p>
            <Steps current={1} />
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
            <Steps current={0} />
            <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
              {FIELDS.map((f) => (
                <div key={f.key} className="space-y-1.5">
                  <Label htmlFor={`clinic-${f.key}`}>{f.label}</Label>
                  <Input
                    id={`clinic-${f.key}`} required minLength={f.min} maxLength={f.max} type={f.type ?? "text"} autoComplete={f.autoComplete}
                    inputMode={f.key === "cnpj" || f.key === "zip_code" ? "numeric" : undefined} value={form[f.key]} onChange={(e) => set(f.key, e.target.value)}
                    className="text-base md:text-sm"
                  />
                </div>
              ))}
              <div className="space-y-1.5">
                <Label htmlFor="clinic-state">Estado</Label>
                <select
                  id="clinic-state" required value={form.state} onChange={(e) => set("state", e.target.value)}
                  className={SELECT}
                >
                  <option value="">Selecione</option>
                  {UFS.map((uf) => <option key={uf} value={uf}>{uf}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="clinic-prescriber">A clínica já tem médico prescritor?</Label>
                <select id="clinic-prescriber" required value={form.prescriber} onChange={(e) => set("prescriber", e.target.value)} className={SELECT}>
                  <option value="">Selecione</option>
                  <option value="sim">Sim, já temos</option>
                  <option value="nao">Não, quero receber um médico</option>
                </select>
              </div>
              {form.prescriber === "nao" && (
                <div className="space-y-1.5">
                  <Label htmlFor="clinic-days">Quantos dias por semana?</Label>
                  <select id="clinic-days" value={form.weekly_days} onChange={(e) => set("weekly_days", e.target.value)} className={SELECT}>
                    <option value="1">1 dia</option>
                    <option value="2">2 dias</option>
                  </select>
                </div>
              )}
              <div className="space-y-2 rounded-2xl border border-border p-4 sm:col-span-2">
                <p className="font-bold text-foreground">Serviço opcional, separado da parceria</p>
                <div className="flex items-start gap-3">
                  <Checkbox id="clinic-digital" checked={digital} onCheckedChange={(v) => setDigital(v === true)} className="mt-0.5" />
                  <Label htmlFor="clinic-digital" className="leading-snug">Quero conhecer a gestão digital (R$ 3.500/mês)</Label>
                </div>
                <p className="text-sm text-muted-foreground">Instagram, Facebook e Google Perfil da Empresa, com 2 postagens por semana em cada um, e assistente virtual no WhatsApp. Não muda o repasse das consultas e dos exames. Você não precisa contratar para ser parceiro, e marcar aqui não gera cobrança.</p>
              </div>
              <div className="min-w-0 space-y-4 sm:col-span-2">
                {contract && (
                  <ContractAccept contract={contract} accepted={accepted} onChange={setAccepted}
                    declaration="Li e aceito o contrato de prestação de serviços entre empresas (B2B), de 90 dias e sem vínculo empregatício, tenho poderes para representar a clínica e concordo com a divisão: consultas 60% médico, 20% clínica e 20% Planta y Raíz; exames 60% clínica, 20% médico que executar ou laudar e 20% Planta y Raíz." />
                )}
                {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
                {offerWhatsApp && (
                  <Button asChild variant="outline" className="w-full gap-2">
                    <a href={whatsappLink} target="_blank" rel="noopener noreferrer"><MessageCircle size={16} /> Enviar pelo WhatsApp</a>
                  </Button>
                )}
                <Button type="submit" disabled={status === "sending" || contractQuery.isLoading} className="h-12 w-full font-black">
                  {status === "sending" ? <Loader2 className="animate-spin" size={18} aria-label="Enviando" /> : contract ? "Aceitar contrato e enviar" : "Enviar cadastro"}
                </Button>
                <p className="text-xs text-muted-foreground">A equipe confere os documentos antes de a clínica aparecer no mapa.</p>
              </div>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
