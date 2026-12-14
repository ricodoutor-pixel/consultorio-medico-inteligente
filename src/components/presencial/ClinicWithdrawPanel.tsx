import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Banknote, KeyRound, Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";

const db = supabase as any;
const brl = (v: number) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const STATUS: Record<string, string> = {
  requested: "enviando",
  processing: "em processamento",
  paid: "pago",
  failed: "recusado (voltou ao saldo)",
  simulado: "registrado (envio automático ainda não liberado)",
};

interface Wallet {
  available: number;
  processing: number;
  paid_total: number;
  account: { masked_pix_key: string; holder_name: string; updated_at: string } | null;
  withdrawals: Array<{ id: string; amount: number; status: string; created_at: string }>;
}

/** Saque Pix da clínica: saldo já com a comissão da plataforma descontada, sem taxa de saque. */
export function ClinicWithdrawPanel({ clinicId }: { clinicId: string }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [pix, setPix] = useState("");
  const [holder, setHolder] = useState("");
  const [doc, setDoc] = useState("");
  const [busy, setBusy] = useState(false);
  const [paying, setPaying] = useState(false);

  const q = useQuery({
    queryKey: ["clinic-wallet", clinicId],
    queryFn: async (): Promise<Wallet> => {
      const { data, error } = await db.rpc("clinic_wallet", { _clinic: clinicId });
      if (error) throw error;
      return data as Wallet;
    },
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ["clinic-wallet", clinicId] });

  const saveAccount = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { error } = await db.rpc("clinic_set_payout_account", { _clinic: clinicId, _pix_key: pix, _holder_name: holder, _holder_document: doc });
    setBusy(false);
    if (error) return toast.error("Confira a chave Pix e o nome do titular.");
    toast.success("Chave Pix de recebimento salva.");
    setEditing(false);
    setPix("");
    refresh();
  };

  const withdraw = async () => {
    const w = q.data;
    if (!w || w.available < 1) return;
    if (!window.confirm(`Sacar ${brl(w.available)} para a chave ${w.account?.masked_pix_key}?`)) return;
    setPaying(true);
    const { data, error } = await supabase.functions.invoke("doctor-pix-payout", { body: { clinicId } });
    setPaying(false);
    if (error || !data?.success) {
      toast.error(data?.error || "Não foi possível fazer o saque agora.");
    } else {
      toast.success(data.status === "paid" ? "Pix enviado!" : data.status === "processing" ? "Pix em processamento no Mercado Pago." : "Saque registrado. O envio automático ainda não foi liberado; a equipe da Planta y Raiz foi avisada.");
    }
    refresh();
  };

  if (q.isLoading) return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="animate-spin" size={14} /> Carregando saldo…</p>;
  if (q.isError || !q.data) return <p className="text-sm text-muted-foreground">Saldo indisponível agora (—).</p>;
  const w = q.data;

  return (
    <Card className="border-emerald-500/30">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><Banknote size={18} /> Saque Pix da clínica</CardTitle>
        <CardDescription>
          Saldo dos atendimentos pagos, já com a comissão da Planta y Raiz descontada. Sem taxa de saque.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-border p-3"><p className="text-xs text-muted-foreground">Disponível para saque</p><p className="text-2xl font-black text-emerald-600">{brl(w.available)}</p></div>
          <div className="rounded-xl border border-border p-3"><p className="text-xs text-muted-foreground">Em processamento</p><p className="text-xl font-black">{brl(w.processing)}</p></div>
          <div className="rounded-xl border border-border p-3"><p className="text-xs text-muted-foreground">Já recebido</p><p className="text-xl font-black">{brl(w.paid_total)}</p></div>
        </div>

        {w.account && !editing ? (
          <div className="flex flex-col gap-2 rounded-xl bg-muted/40 p-3 text-sm sm:flex-row sm:items-center sm:justify-between">
            <span><KeyRound size={14} className="mr-1 inline" /> Chave Pix: <strong>{w.account.masked_pix_key}</strong> · {w.account.holder_name}</span>
            <Button size="sm" variant="outline" onClick={() => { setHolder(w.account?.holder_name ?? ""); setEditing(true); }}>Trocar chave</Button>
          </div>
        ) : (
          <form onSubmit={saveAccount} className="space-y-3 rounded-xl border border-dashed border-border p-3">
            <p className="text-sm font-bold">Cadastre a chave Pix de recebimento da clínica</p>
            <div className="grid gap-2 sm:grid-cols-3">
              <div className="space-y-1"><Label>Chave Pix</Label><Input value={pix} maxLength={140} onChange={(e) => setPix(e.target.value)} placeholder="CNPJ, e-mail, telefone ou chave aleatória" /></div>
              <div className="space-y-1"><Label>Titular</Label><Input value={holder} maxLength={160} onChange={(e) => setHolder(e.target.value)} placeholder="Razão social" /></div>
              <div className="space-y-1"><Label>CNPJ/CPF do titular</Label><Input value={doc} maxLength={20} onChange={(e) => setDoc(e.target.value)} /></div>
            </div>
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={busy} className="font-bold">{busy ? <Loader2 className="animate-spin" size={14} /> : "Salvar chave"}</Button>
              {w.account && <Button type="button" size="sm" variant="outline" onClick={() => setEditing(false)}>Cancelar</Button>}
            </div>
          </form>
        )}

        <Button onClick={withdraw} disabled={paying || !w.account || w.available < 1} className="h-12 w-full gap-2 bg-emerald-600 font-black text-white hover:bg-emerald-700 sm:w-auto">
          {paying ? <Loader2 className="animate-spin" size={16} /> : <Send size={16} />} Sacar {brl(w.available)} agora
        </Button>

        {w.withdrawals.length > 0 && (
          <div className="space-y-1 text-xs">
            <p className="font-bold text-muted-foreground">Últimos saques</p>
            {w.withdrawals.map((x) => (
              <p key={x.id} className="flex justify-between gap-2"><span>{new Date(x.created_at).toLocaleString("pt-BR")}</span><span>{brl(x.amount)} · {STATUS[x.status] ?? x.status}</span></p>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
