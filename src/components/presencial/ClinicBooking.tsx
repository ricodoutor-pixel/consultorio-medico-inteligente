import { useEffect, useState } from "react";
import { CalendarCheck2, CheckCircle2, Copy, Loader2, LogIn, MessageCircle, QrCode } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ExamPrep } from "@/components/presencial/ExamPrep";
import { useAccount } from "@/contexts/AccountContext";
import type { ClinicService, PartnerClinic } from "@/data/partner-clinics";
import { supabase } from "@/integrations/supabase/client";
import { functionErrorMessage } from "@/lib/function-error";
import { formatBRL } from "@/lib/pricing";
import { BRISA_WHATSAPP } from "@/lib/whatsapp-brisa";
import { cn } from "@/lib/utils";
import { PIX_RECEIVER_NOTICE } from "../../../supabase/functions/_shared/payment-catalog";

const TZ = "America/Sao_Paulo";
const dayOf = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: TZ, weekday: "short", day: "2-digit", month: "2-digit" });
const hourOf = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });

/** Consulta só abre com médico aprovado e CRM na unidade (o banco também confere). */
export const isSoon = (s: ClinicService, c: PartnerClinic) => s.kind === "consulta" && !(c.doctor_name && c.doctor_crm);
export const isBookable = (s: ClinicService, c: PartnerClinic) => Boolean(s.kind && s.price) && !isSoon(s, c);

const CREATE_ERRORS: Record<string, string> = {
  slot_taken: "Esse horário acabou de ser ocupado. Escolha outro.",
  too_many_open: "Você já tem 3 agendamentos em aberto. Pague ou aguarde antes de marcar outro.",
  invalid_input: "Confira seu nome e WhatsApp com DDD.",
  login_required: "Entre na sua conta para agendar.",
};

interface Pix { qr_code: string; qr_code_base64: string; amount: number; code: string }
type Step =
  | { name: "form" }
  | { name: "pix"; bookingId: string; pix: Pix }
  | { name: "done"; paid: boolean; code: string; exam?: boolean }
  | { name: "problem"; text: string };

interface Props {
  clinic: PartnerClinic;
  serviceId: string;
  onService: (id: string) => void;
}

export function ClinicBooking({ clinic, serviceId, onService }: Props) {
  const { user, fullName } = useAccount();
  const services = clinic.services.filter((s) => isBookable(s, clinic));
  const service = services.find((s) => s.id === serviceId);

  // null = carregando; "error" = agenda indisponível (cai no WhatsApp).
  const [slots, setSlots] = useState<string[] | "error" | null>(null);
  const [reload, setReload] = useState(0);
  const [day, setDay] = useState("");
  const [at, setAt] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<Step>({ name: "form" });

  useEffect(() => { if (fullName) setName((n) => n || fullName); }, [fullName]);
  useEffect(() => {
    if (!user?.id) return;
    let alive = true;
    void supabase.from("profiles").select("phone").eq("id", user.id).maybeSingle().then(({ data }) => {
      if (alive && data?.phone) setPhone((p) => p || String(data.phone));
    });
    return () => { alive = false; };
  }, [user?.id]);

  useEffect(() => {
    if (!service) return;
    let alive = true;
    setSlots(null);
    setDay("");
    setAt("");
    void (async () => {
      const { data, error: e } = await supabase.rpc("clinic_available_slots" as any, { _slug: clinic.slug, _service_id: service.id } as any);
      if (alive) setSlots(e || !Array.isArray(data) ? "error" : (data as string[]));
    })();
    return () => { alive = false; };
  }, [clinic.slug, service?.id, reload]); // eslint-disable-line react-hooks/exhaustive-deps

  const checkout = async (bookingId: string): Promise<boolean> => {
    const { data, error: e } = await supabase.functions.invoke("mp-checkout", { body: { clinicBookingId: bookingId } });
    if (e || !data?.success) {
      setError(await functionErrorMessage(e, "Não foi possível gerar o Pix agora. Tente de novo."));
      return false;
    }
    setStep(data.reserved
      ? { name: "done", paid: false, code: String(data.code), exam: service?.kind === "exame" }
      : { name: "pix", bookingId, pix: data as Pix });
    return true;
  };

  // Voltou à página com um Pix ainda válido: mostra o mesmo Pix em vez de perder o agendamento.
  useEffect(() => {
    if (!user) return;
    let alive = true;
    void (async () => {
      const { data } = await (supabase.from("clinic_bookings" as any) as any)
        .select("id, code, amount, qr_code, qr_code_base64, partner_clinics!inner(slug)")
        .eq("patient_id", user.id).eq("status", "pending_payment").eq("partner_clinics.slug", clinic.slug)
        .not("qr_code", "is", null).gt("created_at", new Date(Date.now() - 25 * 60_000).toISOString())
        .order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (alive && data) setStep((s) => (s.name === "form" ? { name: "pix", bookingId: data.id, pix: data } : s));
    })();
    return () => { alive = false; };
  }, [user, clinic.slug]);

  // Só o servidor confirma: a tela acompanha a situação gravada pelo webhook.
  const waitingId = step.name === "pix" ? step.bookingId : null;
  const waitingCode = step.name === "pix" ? step.pix.code : "";
  useEffect(() => {
    if (!waitingId) return;
    const timer = setInterval(async () => {
      const { data } = await (supabase.from("clinic_bookings" as any) as any).select("status").eq("id", waitingId).maybeSingle();
      if (data?.status === "paid") setStep({ name: "done", paid: true, code: waitingCode });
      else if (data?.status === "paid_conflict") setStep({ name: "problem", text: `Recebemos seu Pix, mas o horário foi ocupado antes da confirmação. A equipe vai remarcar ou devolver o valor. Código ${waitingCode}.` });
      else if (data && data.status !== "pending_payment") {
        setStep({ name: "form" });
        setError("O prazo deste horário terminou. Escolha de novo.");
        setReload((n) => n + 1);
      }
    }, 5000);
    return () => clearInterval(timer);
  }, [waitingId, waitingCode]);

  if (!services.length) return <p className="text-muted-foreground">Agendamento online em breve nesta unidade.</p>;

  // Exame paga na clínica; consulta paga com Pix (a regra de verdade está no banco).
  const payNow = service?.kind === "consulta";

  const submit = async () => {
    if (busy || !at || !service) return;
    const digits = phone.replace(/\D/g, "");
    if (name.trim().length < 3 || digits.length < 10 || digits.length > 13) return setError(CREATE_ERRORS.invalid_input);
    setBusy(true);
    setError(null);
    try {
      const { data, error: e } = await supabase.rpc("create_clinic_booking" as any, {
        _slug: clinic.slug, _service_id: service.id, _at: at, _name: name.trim(), _whatsapp: digits,
      } as any);
      const row = (Array.isArray(data) ? data[0] : data) as { id: string } | null;
      if (e || !row?.id) {
        const key = Object.keys(CREATE_ERRORS).find((k) => e?.message?.includes(k));
        setError(key ? CREATE_ERRORS[key] : "Não foi possível agendar agora. Tente de novo.");
        if (key === "slot_taken") setReload((n) => n + 1);
        return;
      }
      if (!(await checkout(row.id))) setReload((n) => n + 1);
    } finally {
      setBusy(false);
    }
  };

  const copyPix = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      toast.success("Código Pix copiado.");
    } catch {
      toast.error("Selecione o código e copie manualmente.");
    }
  };

  const whatsapp = `https://wa.me/${BRISA_WHATSAPP}?text=${encodeURIComponent(`Olá! Quero agendar um atendimento presencial na ${clinic.name}.`)}`;

  if (step.name === "done" || step.name === "problem") {
    return (
      <div className="space-y-3 py-6 text-center" role="status">
        {step.name === "done" && step.paid ? <CheckCircle2 size={48} className="mx-auto text-primary" /> : <CalendarCheck2 size={48} className="mx-auto text-primary" />}
        <p className="text-xl font-black text-foreground">
          {step.name === "problem" ? "Precisamos ajustar seu horário" : step.paid ? "Pagamento confirmado" : "Reserva recebida"}
        </p>
        <p className="mx-auto max-w-md text-muted-foreground">
          {step.name === "problem"
            ? step.text
            : step.paid
              ? `Seu horário está garantido. Apresente o código ${step.code} na recepção.`
              : step.exam
                ? `Nada foi cobrado agora. O exame é pago na clínica, no dia. Código ${step.code}.`
                : `Nada foi cobrado. A equipe confirma com você pelo WhatsApp. Código ${step.code}.`}
        </p>
        {step.name === "done" && step.exam && service?.prep?.length ? (
          <div className="mx-auto max-w-md rounded-xl bg-muted p-4"><p className="mb-1 text-left font-bold text-foreground">Como se preparar: {service.name}</p><ExamPrep service={service} note={clinic.page.prep_note} /></div>
        ) : null}
        <Button variant="outline" onClick={() => { setStep({ name: "form" }); onService(""); }}>Fazer outro agendamento</Button>
      </div>
    );
  }

  if (step.name === "pix") {
    return (
      <div className="space-y-4 text-center">
        <p className="flex items-center justify-center gap-2 text-lg font-black text-foreground"><QrCode size={22} className="text-primary" /> Pague {formatBRL(Number(step.pix.amount))} com Pix</p>
        <img src={`data:image/png;base64,${step.pix.qr_code_base64}`} alt="QR Code Pix" className="mx-auto h-56 w-56 rounded-xl bg-white p-3" />
        <Button onClick={() => void copyPix(step.pix.qr_code)} className="h-12 w-full max-w-sm gap-2 font-bold"><Copy size={18} /> Copiar código Pix</Button>
        <p className="flex items-center justify-center gap-2 text-sm text-muted-foreground" role="status">
          <Loader2 className="animate-spin text-primary" size={16} /> Aguardando o banco confirmar. O horário fica reservado por 30 minutos.
        </p>
        <p className="mx-auto max-w-md text-xs text-muted-foreground">{PIX_RECEIVER_NOTICE}</p>
      </div>
    );
  }

  const days = Array.isArray(slots) ? [...new Set(slots.map(dayOf))] : [];
  const hours = Array.isArray(slots) ? slots.filter((x) => dayOf(x) === day) : [];
  const current = !service ? 1 : !day ? 2 : !at ? 3 : 4;
  const price = service ? formatBRL(Number(service.price)) : "";
  const summary = [service?.name, day.replace(".,", ""), at && hourOf(at), price].filter(Boolean).join(" · ");
  const loginTo = `/login?redirect=${encodeURIComponent(`/presencial/${clinic.slug}?servico=${service?.id ?? ""}#agendar`)}`;
  const confirmLabel = payNow ? `Agendar e pagar ${price} com Pix` : "Reservar e pagar na clínica";
  const steps = ["Exame", "Dia", "Horário", "Confirmar"];
  const back = [() => onService(""), () => { setDay(""); setAt(""); }, () => setAt("")];

  return (
    <div className="space-y-4 md:space-y-6">
      <ol className="grid grid-cols-4 gap-2" aria-label="Etapas do agendamento">
        {steps.map((label, i) => (
          <li key={label} aria-current={current === i + 1 ? "step" : undefined}>
            <button type="button" disabled={i + 1 >= current} onClick={() => back[i]?.()} className="block min-h-11 w-full text-left disabled:cursor-default">
              <span className={cn("block h-1.5 rounded-full", i < current ? "bg-primary" : "bg-border")} />
              <span className={cn("mt-2 block whitespace-nowrap text-xs sm:text-sm", current === i + 1 ? "font-bold text-foreground" : "text-muted-foreground")}>{i + 1}. {label}</span>
            </button>
          </li>
        ))}
      </ol>

      {!service && (
        <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label="Escolha o exame">
          {services.map((x) => (
            <button key={x.id} type="button" onClick={() => onService(x.id)} className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-border px-3 py-2 text-left text-[0.95rem] leading-tight md:min-h-12 md:px-4 md:py-3 md:text-base transition-colors hover:border-primary hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
              <span className="font-semibold text-foreground">{x.name}</span><span className="shrink-0 font-bold tabular-nums text-foreground">{formatBRL(Number(x.price))}</span>
            </button>
          ))}
        </div>
      )}

      {service && (
        <div className="space-y-4">
          <p className="text-lg font-black leading-tight text-foreground md:text-xl">{service.name} <span className="whitespace-nowrap tabular-nums text-primary">{price}</span></p>
          {service.prep?.length ? (
            <details className="rounded-xl bg-muted px-4 py-1">
              <summary className="flex min-h-11 cursor-pointer items-center font-bold text-foreground underline">Como se preparar</summary>
              <ExamPrep service={service} note={clinic.page.prep_note} className="pb-3 pt-1" />
            </details>
          ) : null}
          {service.kind === "consulta" && <p className="text-muted-foreground">Acompanhamento humanizado. Quando o médico indicar o tratamento, a receita é válida em todo o Brasil.</p>}
        </div>
      )}

      {service && (slots === null ? (
        <p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="animate-spin" size={16} /> Buscando horários</p>
      ) : slots === "error" || !slots.length ? (
        <div className="space-y-3">
          <p className="text-muted-foreground">{slots === "error" ? "A agenda online não respondeu. Agende com a equipe:" : "Sem horários livres nos próximos dias. Fale com a equipe:"}</p>
          <Button asChild className="h-12 w-full gap-2 font-black"><a href={whatsapp} target="_blank" rel="noopener noreferrer"><MessageCircle size={18} /> Agendar pelo WhatsApp</a></Button>
        </div>
      ) : (
        <>
          <div className="space-y-2">
            <p className="font-bold text-foreground">Escolha o dia</p>
            <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-2" role="group" aria-label="Dia">
              {days.map((d) => {
                const [week, date] = d.split(", ");
                return (
                  <button key={d} type="button" aria-pressed={day === d} onClick={() => { setDay(d); setAt(""); }}
                    className={cn("flex h-14 w-14 shrink-0 md:h-16 md:w-16 flex-col items-center justify-center rounded-xl border transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary", day === d ? "border-primary bg-primary text-primary-foreground" : "border-border text-foreground hover:border-primary")}>
                    <span className="text-sm">{week.replace(".", "")}</span><span className="font-black tabular-nums">{date}</span>
                  </button>
                );
              })}
            </div>
          </div>
          {day && (
            <div className="space-y-2">
              <p className="font-bold text-foreground">Escolha o horário</p>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-6" role="group" aria-label="Horário">
                {hours.map((h) => (
                  <Button key={h} variant={at === h ? "default" : "outline"} aria-pressed={at === h} onClick={() => setAt(h)} className="h-11 px-1 text-base font-bold tabular-nums md:h-12">{hourOf(h)}</Button>
                ))}
              </div>
            </div>
          )}
          {at && (user ? (
            <form id="booking-form" className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
              <div className="space-y-1.5">
                <Label htmlFor="booking-name">Nome completo do paciente</Label>
                <Input id="booking-name" required minLength={3} maxLength={120} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className="h-12 text-base" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="booking-phone">WhatsApp com DDD</Label>
                <Input id="booking-phone" required type="tel" maxLength={20} autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className="h-12 text-base" />
              </div>
              <p className="rounded-xl bg-accent p-3 font-bold text-accent-foreground md:p-4 sm:col-span-2">{summary}</p>
              <Button type="submit" disabled={busy} className="h-12 font-black sm:col-span-2">
                {busy ? <Loader2 className="animate-spin" size={18} aria-label="Agendando" /> : confirmLabel}
              </Button>
            </form>
          ) : (
            <div className="space-y-3">
              <p className="rounded-xl bg-accent p-3 font-bold text-accent-foreground md:p-4">{summary}</p>
              <Button asChild className="h-12 w-full gap-2 font-black"><Link to={loginTo}><LogIn size={18} /> Entrar para agendar</Link></Button>
            </div>
          ))}
        </>
      ))}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      {/* Resumo fixo no celular e no tablet, acima do menu inferior. */}
      {service && Array.isArray(slots) && slots.length > 0 && (
        <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom,0px))] z-40 flex items-center gap-3 border-t border-border bg-background px-4 py-2 shadow-[0_-8px_24px_-12px_hsl(158_85%_10%/0.35)] xl:hidden">
          <p className="line-clamp-2 min-w-0 flex-1 text-sm font-bold leading-tight text-foreground">{summary}</p>
          {at && user ? <Button type="submit" form="booking-form" disabled={busy} className="h-12 shrink-0 font-black">{busy ? <Loader2 className="animate-spin" size={18} aria-label="Agendando" /> : "Reservar"}</Button>
            : at ? <Button asChild className="h-12 shrink-0 font-black"><Link to={loginTo}>Reservar</Link></Button>
            : <Button variant="outline" onClick={() => document.getElementById("agendar")?.scrollIntoView({ behavior: "smooth" })} className="h-12 shrink-0 font-bold">{day ? "Ver horários" : "Ver dias"}</Button>}
        </div>
      )}
    </div>
  );
}
