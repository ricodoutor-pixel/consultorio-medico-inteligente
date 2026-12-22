import React, { useState, useEffect } from "react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { motion } from "framer-motion";
import { Users, DollarSign, TrendingUp, CheckCircle } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

const AdminIndicacoes = () => {
  const { toast } = useToast();
  const [referrals, setReferrals] = useState<any[]>([]);
  const [stats, setStats] = useState({ total: 0, pendingPayouts: 0, completedPayouts: 0 });
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));

  useEffect(() => {
    fetchReferrals();
  }, [month]);

  const fetchReferrals = async () => {
    // This RPC is defined in the partner migration; generated types may lag behind it.
    const rpc = supabase.rpc as unknown as (name: "get_admin_partner_referral_stats", args: { p_month: string }) => PromiseLike<{
      data: { code: string; name: string; stats?: { clicks?: { total?: number } } }[] | null;
      error: unknown;
    }>;
    const { data, error } = await rpc("get_admin_partner_referral_stats", { p_month: month });
    if (error) {
      toast({ title: "Não foi possível carregar", description: "Os totais de parceiros não estão disponíveis agora.", variant: "destructive" });
      return;
    }
    const rows = Array.isArray(data) ? data : [];
    setReferrals(rows);
    setStats({
      total: rows.reduce((sum, row: any) => sum + Number(row.stats?.clicks?.total || 0), 0),
      pendingPayouts: 0,
      completedPayouts: 0,
    });
  };

  return (
    <div className="min-h-dvh bg-background flex flex-col">
      <Navbar />
      <div className="container mx-auto py-8 flex-1">
        <div className="flex justify-between items-center mb-8">
          <div>
            <h1 className="text-3xl font-black font-display tracking-tight text-foreground">Painel de Indicações (Admin)</h1>
            <p className="text-muted-foreground mt-2">Totais mensais de parceiros — sem dados pessoais de pacientes ou profissionais.</p>
          </div>
          <Button asChild variant="outline" size="sm">
            <a href="/admin/educacao-continuada">Educação continuada</a>
          </Button>
          <label className="text-sm font-bold">
            Mês
            <input
              type="month"
              value={month}
              onChange={(event) => setMonth(event.target.value)}
              className="ml-3 rounded-lg border border-border bg-background px-3 py-2"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
          <Card>
            <CardContent className="p-6 flex items-center gap-4">
              <div className="p-3 bg-primary/10 rounded-full">
                <Users className="text-primary h-6 w-6" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground font-medium">Total de Indicações</p>
                <h3 className="text-2xl font-bold">{stats.total}</h3>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6 flex items-center gap-4">
              <div className="p-3 bg-amber-500/10 rounded-full">
                <DollarSign className="text-amber-500 h-6 w-6" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground font-medium">Cadastros de médicos</p>
                <h3 className="text-2xl font-bold">
                  {referrals.reduce((sum, row: any) => sum + Number(row.stats?.doctor_signups || 0), 0)}
                </h3>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6 flex items-center gap-4">
              <div className="p-3 bg-green-500/10 rounded-full">
                <CheckCircle className="text-green-500 h-6 w-6" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground font-medium">Cadastros de pacientes</p>
                <h3 className="text-2xl font-bold">
                  {referrals.reduce((sum, row: any) => sum + Number(row.stats?.patient_signups || 0), 0)}
                </h3>
              </div>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Conversões por parceiro</CardTitle>
            <CardDescription>Somente totais mensais. Nenhum dado pessoal é exibido nesta tela.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Parceiro</TableHead>
                    <TableHead>Código</TableHead>
                    <TableHead>Cliques</TableHead>
                    <TableHead>Médicos</TableHead>
                    <TableHead>Aprovados</TableHead>
                    <TableHead>Pacientes</TableHead>
                    <TableHead>Orientações pagas</TableHead>
                    <TableHead>Consultas pagas</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {referrals.map((ref) => (
                    <TableRow key={ref.code}>
                      <TableCell className="font-medium">{ref.name}</TableCell>
                      <TableCell><Badge variant="outline">{ref.code}</Badge></TableCell>
                      <TableCell>{ref.stats?.clicks?.total ?? 0}</TableCell>
                      <TableCell>{ref.stats?.doctor_signups ?? 0}</TableCell>
                      <TableCell>{ref.stats?.approved_doctors ?? 0}</TableCell>
                      <TableCell>{ref.stats?.patient_signups ?? 0}</TableCell>
                      <TableCell>{ref.stats?.orientation_payments ?? 0}</TableCell>
                      <TableCell>{ref.stats?.consultation_payments ?? 0}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      </div>
      <Footer />
    </div>
  );
};

export default AdminIndicacoes;
