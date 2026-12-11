import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Loader2, Mic, Send, X } from "lucide-react";
import { BrisaVoiceAssistant } from "@/components/diagnostics/BrisaVoiceAssistant";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { PartnerClinic } from "@/data/partner-clinics";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import brisaImg from "@/assets/brisa-enfermeira.webp";

const PHRASES = ["Qualidade de vida", "Coração em dia", "Cuidado para os 50+", "Treine com segurança", "Viva melhor"];
const KEY = "pyr-clinica-contato";
const PROFILES = ["Sou paciente", "Sou médico(a)", "Tenho uma clínica", "Sou de academia ou clube"];

type Step = "name" | "profile" | "whatsapp" | "email" | "consent";
interface Msg { me?: boolean; text: string }

const firstName = (s: string) => s.trim().split(/\s+/)[0]?.slice(0, 30) ?? "";
const validEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.trim());

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- API de voz do navegador sem tipos oficiais
const Recognition = (): any => (typeof window === "undefined" ? null : (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition || null);

/** Frases brancas que trocam devagar dentro do botão; paradas para quem pede menos movimento. */
function Phrases() {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => setI((n) => (n + 1) % PHRASES.length), 2200);
    return () => clearInterval(t);
  }, []);
  return <span key={i} className="block animate-[pyr-blink_2.2s_ease-in-out] motion-reduce:animate-none">{PHRASES[i]}</span>;
}

/** Antes da conversa gratuita: nome, perfil, WhatsApp e e-mail, em forma de chat. */
function LeadChat({ clinic, onDone, onClose }: { clinic: PartnerClinic; onDone: (name: string) => void; onClose: () => void }) {
  const [step, setStep] = useState<Step>("name");
  const [msgs, setMsgs] = useState<Msg[]>([{ text: "Que bom ter você por aqui! Sou a Enfª Brisa, assistente virtual." }, { text: "Qual é o seu nome?" }]);
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [consent, setConsent] = useState(false);
  const [listening, setListening] = useState(false);
  const data = useRef({ name: "", profile: "", whatsapp: "", email: "" });
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); input.current?.focus(); }, [msgs, step]);

  const say = (me: string, ...next: string[]) => setMsgs((m) => [...m, { me: true, text: me }, ...next.map((text) => ({ text }))]);

  const answer = (raw: string) => {
    const v = raw.trim();
    setError("");
    if (step === "name") {
      if (v.length < 2) return setError("Diga ou escreva o seu nome.");
      data.current.name = v.slice(0, 120);
      say(v, `Prazer, ${firstName(v)}! Você é paciente, médico ou tem uma clínica?`);
      setStep("profile");
    } else if (step === "profile") {
      data.current.profile = v;
      say(v, "Qual é o seu WhatsApp com DDD? Assim nossa equipe consegue falar com você.");
      setStep("whatsapp");
    } else if (step === "whatsapp") {
      const digits = v.replace(/\D/g, "");
      if (digits.length < 10 || digits.length > 13) return setError("Confira o número: são o DDD e o telefone, como 11 99999-9999.");
      data.current.whatsapp = digits;
      say(v, "E o seu e-mail?");
      setStep("email");
    } else if (step === "email") {
      const email = v.replace(/\s+arroba\s+/gi, "@").replace(/\s+ponto\s+/gi, ".").replace(/\s/g, "").toLowerCase();
      if (!validEmail(email)) return setError("Confira o e-mail, por exemplo nome@gmail.com.");
      data.current.email = email.slice(0, 160);
      say(email, "Obrigada! Para continuar, confirme abaixo e toque em Falar com a Brisa.");
      setStep("consent");
    }
    setValue("");
  };

  const submit = (e: FormEvent) => { e.preventDefault(); answer(value); };

  const dictate = () => {
    const R = Recognition();
    if (!R || listening) return;
    const rec = new R();
    rec.lang = "pt-BR";
    rec.interimResults = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (ev: any) => setValue(String(ev.results?.[0]?.[0]?.transcript ?? ""));
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    setListening(true);
    try { rec.start(); } catch { setListening(false); }
  };

  const finish = () => {
    if (!consent) return setError("Marque que concorda para continuar.");
    const d = data.current;
    // Abre a conversa ainda dentro do toque (microfone e voz exigem); o contato é salvo em seguida.
    onDone(firstName(d.name));
    const row = {
      name: d.name, whatsapp: d.whatsapp, source: `clinica:${clinic.slug}`.slice(0, 60), lead_score: 0,
      metadata: { email: d.email, perfil: d.profile, clinica: clinic.slug, consentimento: new Date().toISOString(), canal: "brisa-voz" },
    };
    const save = (n: number) => void supabase.from("leads" as never).insert(row as never).then(({ error: err }) => { if (err && n > 0) setTimeout(() => save(n - 1), 3000); });
    save(1);
    try { localStorage.setItem(KEY, firstName(d.name)); } catch { /* modo privado */ }
  };

  const inputType = step === "whatsapp" ? "tel" : step === "email" ? "email" : "text";
  return (
    <div className="flex max-h-[85dvh] flex-col">
      <div className="flex items-center justify-between gap-3 bg-[hsl(158_70%_22%)] px-4 py-3 text-white">
        <div className="flex items-center gap-3">
          <img src={brisaImg} alt="" className="h-10 w-10 rounded-full bg-white object-cover object-top" />
          <div><DialogTitle className="text-base font-black text-white">Enfª Brisa</DialogTitle><DialogDescription className="text-xs text-white/85">Assistente virtual da Planta y Raiz</DialogDescription></div>
        </div>
        <button type="button" onClick={onClose} aria-label="Fechar" className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-white/15"><X size={22} /></button>
      </div>
      <div className="flex-1 space-y-3 overflow-y-auto bg-[hsl(150_40%_96%)] p-4" aria-live="polite">
        {msgs.map((m, i) => (
          <p key={i} className={cn("w-fit max-w-[85%] rounded-2xl border px-4 py-2.5 text-lg leading-snug", m.me ? "ml-auto border-transparent bg-[hsl(158_45%_45%)] text-white" : "border-border bg-white text-foreground")}>{m.text}</p>
        ))}
        {step === "profile" && (
          <div className="flex flex-wrap justify-end gap-2">
            {PROFILES.map((p) => <button key={p} type="button" onClick={() => answer(p)} className="min-h-11 rounded-2xl border-2 border-[hsl(158_45%_45%)] bg-white px-4 text-base font-bold text-[hsl(158_70%_22%)] hover:bg-[hsl(158_45%_45%)] hover:text-white">{p}</button>)}
          </div>
        )}
        {step === "consent" && (
          <div className="space-y-3 rounded-2xl border border-border bg-white p-4">
            <div className="flex items-start gap-3">
              <Checkbox id="lead-consent" checked={consent} onCheckedChange={(v) => setConsent(v === true)} className="mt-1 h-5 w-5" />
              <label htmlFor="lead-consent" className="text-base leading-snug text-foreground">Concordo que a Planta y Raiz guarde meu nome, WhatsApp e e-mail para me atender e me enviar novidades. Posso pedir para apagar quando quiser. <Link to="/privacidade" target="_blank" className="font-semibold underline">Privacidade</Link></label>
            </div>
            <button type="button" onClick={finish} className="flex h-14 w-full items-center justify-center gap-2 rounded-full bg-[hsl(152_80%_38%)] text-lg font-black text-white hover:bg-[hsl(152_80%_32%)]"><Mic size={22} /> Falar com a Brisa <ArrowRight size={20} /></button>
          </div>
        )}
        {error && <p role="alert" className="text-base font-semibold text-destructive">{error}</p>}
        <div ref={end} />
      </div>
      {step !== "profile" && step !== "consent" && (
        <form onSubmit={submit} className="flex items-center gap-2 border-t border-border bg-white p-3">
          <input ref={input} value={value} onChange={(e) => setValue(e.target.value)} type={inputType} inputMode={step === "whatsapp" ? "tel" : undefined}
            autoComplete={step === "name" ? "name" : step === "whatsapp" ? "tel" : "email"} maxLength={160} aria-label={msgs[msgs.length - 1]?.text}
            placeholder={step === "name" ? "Seu nome" : step === "whatsapp" ? "(11) 99999-9999" : "nome@email.com"}
            className="h-14 min-w-0 flex-1 rounded-2xl border-2 border-border px-4 text-lg text-foreground focus:border-[hsl(158_45%_45%)] focus:outline-none" />
          {Recognition() && <button type="button" onClick={dictate} aria-label="Falar em vez de escrever" className={cn("flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border-2 border-[hsl(158_45%_45%)] text-[hsl(158_70%_22%)]", listening && "animate-pulse bg-[hsl(158_45%_45%)] text-white")}>{listening ? <Loader2 className="animate-spin" size={22} /> : <Mic size={22} />}</button>}
          <button type="submit" aria-label="Enviar" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[hsl(152_80%_38%)] text-white"><Send size={22} /></button>
        </form>
      )}
    </div>
  );
}

/** Botão verde do topo da clínica: contato primeiro, depois conversa por voz com a Enfª Brisa. */
export function ClinicVoiceAgent({ clinic }: { clinic: PartnerClinic }) {
  const [known, setKnown] = useState(() => { try { return localStorage.getItem(KEY) || ""; } catch { return ""; } });
  const [gate, setGate] = useState(false);
  const openRef = useRef<() => void>(() => {});

  return (
    <>
      <BrisaVoiceAssistant clinic={clinic} visitorName={known || undefined} trigger={(open) => {
        openRef.current = open;
        return (
          <button type="button" onClick={() => (known ? open() : setGate(true))}
            className="group flex w-full max-w-lg items-center gap-3 rounded-full bg-[hsl(152_80%_38%)] p-2 pr-6 text-left text-white shadow-[0_10px_40px_hsl(152_80%_38%/0.45)] transition-transform hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/70">
            <span className="relative shrink-0">
              <img src={brisaImg} alt="" className="h-14 w-14 rounded-full border-2 border-white bg-white object-cover object-top md:h-16 md:w-16" />
              <span className="absolute -bottom-0.5 -right-0.5 flex h-6 w-6 items-center justify-center rounded-full bg-white text-[hsl(152_80%_30%)]"><Mic size={14} /></span>
            </span>
            <span className="min-w-0">
              <span className="block text-xl font-black leading-tight md:text-2xl"><Phrases /></span>
              <span className="block text-sm font-semibold text-white/95 md:text-base">Fale com nossa agente: toque e fale</span>
            </span>
          </button>
        );
      }} />
      <Dialog open={gate} onOpenChange={setGate}>
        <DialogContent className="max-w-md gap-0 overflow-hidden p-0 [&>button]:hidden">
          <LeadChat clinic={clinic} onClose={() => setGate(false)} onDone={(name) => { setGate(false); setKnown(name); openRef.current(); }} />
        </DialogContent>
      </Dialog>
    </>
  );
}
