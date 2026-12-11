import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock, Loader2, XCircle } from "lucide-react";
import { Footer } from "@/components/Footer";
import { Navbar } from "@/components/Navbar";
import { ContractAccept } from "@/components/presencial/ContractAccept";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAccount } from "@/contexts/AccountContext";
import { useLightPage } from "@/hooks/useLightPage";
import { supabase } from "@/integrations/supabase/client";
import { downloadContractPdf, useB2bContract } from "@/lib/b2b-contract";
import { UFS } from "@/lib/clinic-route";

const db = supabase as any;
const EMPTY = { doctor_name: "", crm_number: "", crm_uf: "", email: "", phone: "", cities: "", days: "2", notes: "" };
const FILE_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "application/pdf": "pdf" };
const SELECT = "h-10 w-full rounded-md border border-input bg-background px-3 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:text-sm";

const SUMMARY = [
  ["Cadastro", "Gratuito. O médico não paga para se cadastrar nem para sacar."],
  ["Planos", "Opcionais, com os mesmos valores e benefícios dos médicos da vitrine."],
  ["Dias", "Em geral 1 ou 2 por semana, combinados por escrito e só com agenda mínima formada."],
  ["Cidades", "As que você informar no cadastro."],
  ["Divisão", "Consultas: 60% médico, 20% clínica e 20% Planta y Raíz. Exames: 20% para quem executar ou laudar. Quem apenas solicita não recebe."],
  ["Recebimento", "Por Pix, até o 10º dia útil do mês seguinte ao atendimento realizado."],
  ["Deslocamento", "Por conta do médico, salvo combinação por escrito."],
] as const;

const STATUS = {
  pending_kyc: { icon: Clock, title: "Cadastro em análise", text: "A equipe está conferindo seus documentos." },
  approved: { icon: CheckCircle2, title: "Você está habilitado", text: "A equipe vai combinar com você cidade, dias e agenda mínima." },
  rejected: { icon: XCircle, title: "Cadastro não aprovado", text: "Fale com a equipe se quiser entender o motivo." },
} as const;

export default function MedicoPresencial() {
  useLightPage();
  const { user, loading } = useAccount();
  const cache = useQueryClient();
  const [form, setForm] = useState(EMPTY);
  const [file, setFile] = useState<File | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const contractQuery = useB2bContract("medico");
  const contract = contractQuery.data?.contract;

  const mine = useQuery({
    queryKey: ["my-in-person", user?.id],
    enabled: Boolean(user?.id),
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const [a, s] = await Promise.all([
        db.from("prescriber_in_person_applications").select("*").eq("user_id", user!.id).maybeSingle(),
        db.from("b2b_contract_acceptances").select("snapshot").eq("kind", "medico").eq("user_id", user!.id).order("accepted_at", { ascending: false }).limit(1).maybeSingle(),
      ]);
      if (a.error && !["PGRST205", "42P01"].includes(a.error.code)) throw a.error;
      return { application: a.data ?? null, snapshot: (s.data?.snapshot as string) ?? null };
    },
  });
  const app = mine.data?.application;
  const fix = app?.kyc_status === "pending_kyc" && app.kyc_notes;

  // Um pedido de ajuste volta com o formulário já preenchido.
  useEffect(() => {
    if (app) setForm({
      doctor_name: app.doctor_name, crm_number: app.crm_number, crm_uf: app.crm_uf, email: app.email, phone: app.phone,
      cities: app.cities_states.join(", "), days: String(app.preferred_days_per_week), notes: app.availability_notes ?? "",
    });
    else if (user?.email) setForm((f) => ({ ...f, email: f.email || user.email! }));
  }, [app, user?.email]);

  const set = (k: keyof typeof EMPTY, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !user || !contract) return;
    const ext = file && FILE_TYPES[file.type];
    if (!file || !ext || file.size > 10 * 1024 * 1024) return setError("Envie a carteira do CRM em foto JPG, PNG ou PDF de até 10 MB.");
    const phone = form.phone.replace(/\D/g, "");
    if (phone.length < 10 || phone.length > 13) return setError("Confira o WhatsApp: inclua o DDD.");
    const cities = form.cities.split(/[,;\n]/).map((c) => c.trim()).filter(Boolean);
    if (!cities.length) return setError("Informe pelo menos uma cidade.");
    if (!accepted) return setError("Leia o contrato e marque que aceita.");
    setError("");
    setBusy(true);
    const path = `${user.id}/presencial-crm-${crypto.randomUUID()}.${ext}`;
    const up = await supabase.storage.from("doctor-kyc-documents").upload(path, file, { contentType: file.type });
    const { error: rpcError } = up.error ? { error: up.error } : await db.rpc("submit_prescriber_application", {
      _data: { ...form, phone, cities, crm_document_path: path }, _version: contract.version, _accepted: true,
    });
    setBusy(false);
    if (rpcError) {
      return setError(up.error ? "Não conseguimos enviar o documento. Tente de novo."
        : /crm_taken/.test(rpcError.message) ? "Este CRM já está em outro cadastro. Fale com a equipe."
        : "Não conseguimos salvar o cadastro. Confira os dados e tente de novo.");
    }
    setAccepted(false);
    setFile(null);
    window.scrollTo({ top: 0 });
    void cache.invalidateQueries({ queryKey: ["my-in-person"] });
  };

  const st = app ? STATUS[app.kyc_status as keyof typeof STATUS] : null;
  const showForm = !app || fix;

  return (
    <div className="min-h-dvh bg-background">
      <Navbar />
      <main className="container mx-auto max-w-3xl space-y-6 px-4 pb-24 pt-20 md:space-y-8 md:pb-28 md:pt-28">
        <header className="space-y-3">
          <h1 className="text-balance text-[1.6rem] font-black leading-tight tracking-tight text-foreground md:text-4xl">Atenda presencialmente pela Planta y Raiz</h1>
          <p className="text-base text-muted-foreground md:text-lg">Para médicos com CRM ativo. Você atende 1 ou 2 dias por semana em clínicas parceiras, quando a agenda mínima estiver formada. Cada consulta paga é dividida em 60% médico, 20% clínica e 20% Planta y Raíz.</p>
          <p className="font-semibold text-foreground">O cadastro é gratuito. <Link to="/planos" className="text-primary underline">Ver os planos opcionais</Link> · <Link to="/farmacias-parceiras" className="text-primary underline">Sou farmácia</Link></p>
          {!loading && !user && (
            <div className="grid grid-cols-2 gap-2 pt-1 sm:flex sm:flex-wrap sm:gap-3 sm:pt-2">
              <Button asChild className="h-12 px-2 font-bold sm:px-7"><Link to="/cadastro?redirect=%2Fmedico-presencial">Fazer meu cadastro</Link></Button>
              <Button asChild variant="outline" className="h-12 px-2 font-bold sm:px-7"><Link to="/login?redirect=%2Fmedico-presencial">Já tenho conta</Link></Button>
            </div>
          )}
        </header>

        {(loading || (user && mine.isPending)) && <p className="text-muted-foreground">Carregando</p>}
        {mine.isError && <p role="alert" className="text-destructive">Não conseguimos abrir seu cadastro agora. Atualize a página em instantes.</p>}

        {st && (
          <section role="status" className="space-y-3 rounded-2xl border border-border bg-muted/40 p-5">
            <p className="flex items-center gap-2 text-xl font-bold text-foreground"><st.icon className="text-primary" size={24} /> {fix ? "Falta um ajuste" : st.title}</p>
            <p className="text-muted-foreground">{fix ? app.kyc_notes : st.text}</p>
            {mine.data?.snapshot && <Button variant="outline" onClick={() => void downloadContractPdf(mine.data!.snapshot!, "contrato-planta-y-raiz.pdf")}>Baixar meu contrato</Button>}
          </section>
        )}

        {contractQuery.data && !contract && <p role="alert" className="rounded-2xl bg-muted p-5 font-semibold text-foreground">O cadastro de médicos abre em breve.</p>}
        {contractQuery.isError && <p role="alert" className="text-destructive">Não conseguimos carregar o contrato. Atualize a página em instantes.</p>}

        {(!user || mine.isSuccess) && showForm && contract && (
          <section aria-labelledby="resumo-t" className="space-y-3 rounded-2xl bg-muted p-4 md:space-y-4 md:p-5">
            <h2 id="resumo-t" className="text-lg font-black md:text-xl text-foreground">{user ? "Resumo antes de assinar" : "Como funciona"}</h2>
            <dl className="space-y-2 md:space-y-3">
              {SUMMARY.map(([t, d]) => <div key={t} className="grid gap-x-4 sm:grid-cols-[9rem_1fr]"><dt className="font-bold text-foreground">{t}</dt><dd className="text-muted-foreground">{d}</dd></div>)}
            </dl>
            <p className="border-t border-border pt-3 text-muted-foreground">No online a taxa é 7%, só pela tecnologia. No presencial é 20%, porque inclui tecnologia, agenda e coordenação com a clínica.</p>
          </section>
        )}

        {mine.isSuccess && showForm && contract && (
          <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="mp-name">Nome completo</Label><Input id="mp-name" required minLength={5} maxLength={120} autoComplete="name" value={form.doctor_name} onChange={(e) => set("doctor_name", e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="mp-crm">Número do CRM</Label><Input id="mp-crm" required inputMode="numeric" pattern="\d{3,10}" title="Só números" value={form.crm_number} onChange={(e) => set("crm_number", e.target.value)} /></div>
            <div className="space-y-1.5">
              <Label htmlFor="mp-uf">Estado do CRM</Label>
              <select id="mp-uf" required value={form.crm_uf} onChange={(e) => set("crm_uf", e.target.value)} className={SELECT}><option value="">Selecione</option>{UFS.map((u) => <option key={u}>{u}</option>)}</select>
            </div>
            <div className="space-y-1.5"><Label htmlFor="mp-email">E-mail</Label><Input id="mp-email" type="email" required maxLength={160} autoComplete="email" value={form.email} onChange={(e) => set("email", e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="mp-phone">WhatsApp com DDD</Label><Input id="mp-phone" type="tel" required autoComplete="tel" value={form.phone} onChange={(e) => set("phone", e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="mp-cities">Cidades onde pode atender</Label><Input id="mp-cities" required maxLength={400} placeholder="Barueri/SP, Campinas/SP" value={form.cities} onChange={(e) => set("cities", e.target.value)} /></div>
            <div className="space-y-1.5">
              <Label htmlFor="mp-days">Dias por semana</Label>
              <select id="mp-days" value={form.days} onChange={(e) => set("days", e.target.value)} className={SELECT}>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n === 1 ? "1 dia" : `${n} dias`}</option>)}</select>
            </div>
            <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="mp-doc">Foto ou PDF da carteira do CRM</Label><Input id="mp-doc" type="file" required accept="image/jpeg,image/png,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></div>
            <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="mp-notes">Melhores dias e horários (opcional)</Label><Textarea id="mp-notes" maxLength={600} value={form.notes} onChange={(e) => set("notes", e.target.value)} /></div>
            <div className="space-y-4 sm:col-span-2">
              <ContractAccept contract={contract} accepted={accepted} onChange={setAccepted}
                declaration={`Li e aceito o contrato versão ${contract.version.split("-").pop()}, declaro que meu CRM está ativo e concordo com a divisão de 60% médico, 20% clínica e 20% Planta y Raíz nas consultas. Nos exames que eu executar ou laudar, recebo 20%.`} />
              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
              <Button type="submit" disabled={busy} className="h-12 w-full font-black">{busy ? <Loader2 className="animate-spin" size={18} aria-label="Enviando" /> : "Aceitar contrato e enviar"}</Button>
            </div>
          </form>
        )}
      </main>
      <Footer />
    </div>
  );
}
