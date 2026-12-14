import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BookCheck, Inbox, Loader2, Plus, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Navbar } from "@/components/Navbar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";

const db = supabase as any;

interface InboxItem { id: string; question: string; channel: string; reason: string; occurrences: number; last_seen: string }
interface Curated { id: string; question: string; answer: string; active: boolean; updated_at: string }

/** Curadoria da Enfª Brisa: o que ela não soube responder vira resposta padrão em 1 clique. */
export default function AdminBrisaCuradoria() {
  const qc = useQueryClient();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [newQ, setNewQ] = useState("");
  const [newA, setNewA] = useState("");

  const inbox = useQuery({
    queryKey: ["brisa-inbox"],
    queryFn: async (): Promise<InboxItem[]> => {
      const { data, error } = await db.from("brisa_question_inbox").select("id, question, channel, reason, occurrences, last_seen")
        .eq("status", "aberta").order("occurrences", { ascending: false }).order("last_seen", { ascending: false }).limit(100);
      if (error) throw error;
      return data ?? [];
    },
  });
  const curated = useQuery({
    queryKey: ["brisa-curated"],
    queryFn: async (): Promise<Curated[]> => {
      const { data, error } = await db.from("brisa_curated_answers").select("id, question, answer, active, updated_at").order("updated_at", { ascending: false }).limit(200);
      if (error) throw error;
      return data ?? [];
    },
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["brisa-inbox"] });
    qc.invalidateQueries({ queryKey: ["brisa-curated"] });
  };

  const teach = async (inboxId: string | null, question: string, answer: string) => {
    if (answer.trim().length < 3 || question.trim().length < 3) return toast.error("Escreva a pergunta e a resposta.");
    setBusy(inboxId ?? "novo");
    const { error } = await db.rpc("brisa_answer_question", { _inbox_id: inboxId, _question: question, _answer: answer });
    setBusy(null);
    if (error) return toast.error("Não foi possível salvar.");
    toast.success("Pronto! A Enfª Brisa já usa esta resposta (em até 1 minuto).");
    if (inboxId) setDrafts((d) => ({ ...d, [inboxId]: "" }));
    else { setNewQ(""); setNewA(""); }
    refresh();
  };

  const ignore = async (id: string) => {
    const { error } = await db.from("brisa_question_inbox").update({ status: "ignorada" }).eq("id", id);
    if (error) return toast.error("Não foi possível marcar.");
    refresh();
  };

  const toggle = async (c: Curated) => {
    const { error } = await db.from("brisa_curated_answers").update({ active: !c.active, updated_at: new Date().toISOString() }).eq("id", c.id);
    if (error) return toast.error("Não foi possível alterar.");
    refresh();
  };

  return (
    <div className="min-h-dvh bg-background">
      <Navbar />
      <main className="container mx-auto max-w-5xl space-y-6 px-4 pb-16 pt-28">
        <div>
          <h1 className="flex items-center gap-2 font-display text-2xl font-black"><Sparkles className="text-primary" /> Curadoria da Enfª Brisa</h1>
          <p className="text-sm text-muted-foreground">
            Perguntas que a Brisa não soube responder bem (sem telefone, e-mail ou CPF). Escreva a resposta padrão e ela passa a usar para todos os próximos contatos, no WhatsApp e no site.
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base"><Inbox size={18} /> Caixa de perguntas ({inbox.data?.length ?? "—"})</CardTitle>
            <CardDescription>As mais repetidas aparecem primeiro.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {inbox.isLoading && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="animate-spin" size={14} /> Carregando…</p>}
            {inbox.isError && <p className="text-sm text-destructive">Não foi possível carregar a caixa.</p>}
            {inbox.data?.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma pergunta pendente. 🎉</p>}
            {inbox.data?.map((q) => (
              <div key={q.id} className="space-y-2 rounded-xl border border-border p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-bold text-sm">"{q.question}"</p>
                  <Badge variant="outline">{q.occurrences}x</Badge>
                  <Badge variant="outline">{q.channel}</Badge>
                  {q.reason === "ia_indisponivel" && <Badge variant="outline">IA fora do ar</Badge>}
                </div>
                <Textarea rows={3} maxLength={1500} placeholder="Escreva a resposta padrão da Planta y Raiz…" value={drafts[q.id] ?? ""} onChange={(e) => setDrafts((d) => ({ ...d, [q.id]: e.target.value }))} />
                <div className="flex gap-2">
                  <Button size="sm" className="gap-1.5 font-bold" disabled={busy === q.id} onClick={() => teach(q.id, q.question, drafts[q.id] ?? "")}>
                    {busy === q.id ? <Loader2 className="animate-spin" size={14} /> : <BookCheck size={14} />} Ensinar à Brisa
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => ignore(q.id)}>Ignorar</Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base"><Plus size={18} /> Nova resposta padrão</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <Input placeholder="Pergunta (ex.: Vocês atendem por convênio?)" maxLength={500} value={newQ} onChange={(e) => setNewQ(e.target.value)} />
            <Textarea rows={3} maxLength={1500} placeholder="Resposta oficial" value={newA} onChange={(e) => setNewA(e.target.value)} />
            <Button size="sm" className="font-bold" disabled={busy === "novo"} onClick={() => teach(null, newQ, newA)}>Salvar</Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Respostas que a Brisa usa ({curated.data?.filter((c) => c.active).length ?? "—"} ativas)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {curated.data?.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma resposta padrão ainda.</p>}
            {curated.data?.map((c) => (
              <div key={c.id} className={`rounded-xl border p-3 text-sm ${c.active ? "border-border" : "border-dashed border-border opacity-60"}`}>
                <p className="font-bold">{c.question}</p>
                <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{c.answer}</p>
                <Button size="sm" variant="outline" className="mt-2" onClick={() => toggle(c)}>{c.active ? "Desativar" : "Reativar"}</Button>
              </div>
            ))}
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
