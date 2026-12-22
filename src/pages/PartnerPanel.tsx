import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Card, CardContent } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";

type PartnerStats = {
  error?: string;
  partner?: string;
  month?: string;
  clicks?: { total: number; medicos: number; pacientes: number };
  doctor_signups?: number;
  approved_doctors?: number;
  patient_signups?: number;
  orientation_payments?: number;
  consultation_payments?: number;
};

export default function PartnerPanel() {
  const [params] = useSearchParams();
  const code = (params.get("codigo") || "WECANN").trim().toUpperCase();
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [stats, setStats] = useState<PartnerStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      if (!data.session) {
        setStats({ error: "login_required" });
        setLoading(false);
        return;
      }
      // This RPC is defined in the partner migration; generated types may lag behind it.
      const rpc = supabase.rpc as unknown as (name: "get_partner_referral_stats", args: { p_code: string; p_month: string }) => PromiseLike<{
        data: PartnerStats | null;
        error: unknown;
      }>;
      const { data: result, error } = await rpc("get_partner_referral_stats", {
        p_code: code,
        p_month: month,
      });
      if (!active) return;
      if (error) setStats({ error: "forbidden" });
      else setStats((result as PartnerStats) || { error: "forbidden" });
      setLoading(false);
    });
    return () => { active = false; };
  }, [code, month]);

  return (
    <div className="min-h-dvh bg-background">
      <Navbar />
      <main className="container mx-auto max-w-5xl px-4 pt-28 pb-16">
        <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-bold text-primary">Painel do parceiro</p>
            <h1 className="text-3xl font-black">Wecann Academy</h1>
          </div>
          <label className="text-sm font-bold">
            Mês
            <input
              type="month"
              value={month}
              onChange={(event) => setMonth(event.target.value)}
              className="ml-2 rounded-lg border border-border bg-background px-3 py-2"
            />
          </label>
        </div>

        {loading ? (
          <p className="text-muted-foreground">Carregando totais...</p>
        ) : stats?.error ? (
          <Card><CardContent className="p-6 text-sm text-muted-foreground">
            {stats.error === "login_required"
              ? "Faça login com a conta autorizada para ver os números deste parceiro."
              : "Esta conta não possui acesso a este parceiro."}
          </CardContent></Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[
              ["Cliques totais", stats?.clicks?.total ?? 0],
              ["Cliques médicos", stats?.clicks?.medicos ?? 0],
              ["Cliques pacientes", stats?.clicks?.pacientes ?? 0],
              ["Cadastros médicos", stats?.doctor_signups ?? 0],
              ["Médicos aprovados", stats?.approved_doctors ?? 0],
              ["Cadastros pacientes", stats?.patient_signups ?? 0],
              ["Pagamentos Orientação Técnica", stats?.orientation_payments ?? 0],
              ["Pagamentos consultas", stats?.consultation_payments ?? 0],
            ].map(([label, value]) => (
              <Card key={String(label)}>
                <CardContent className="p-5">
                  <p className="text-sm text-muted-foreground">{label}</p>
                  <p className="mt-1 text-3xl font-black text-primary">{String(value)}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </main>
      <Footer />
    </div>
  );
}
