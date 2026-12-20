import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { safeHttpsUrl, type AdminEducationPartner } from "@/lib/education-partners";

type Draft = {
  show: boolean;
  name: string;
  course_name: string;
  course_url: string;
  logo_url: string;
  course_workload: string;
  is_free: "" | "true" | "false";
  commission_note: string;
};

const ERRORS: Record<string, string> = {
  forbidden: "Somente administradores podem alterar parceiros.",
  partner_not_found: "Parceiro não encontrado.",
  invalid_course_url: "O link do curso precisa começar com https://",
  invalid_logo_url: "O link do logo precisa começar com https://",
  course_url_required: "Cole o link exclusivo do curso antes de mostrar na página.",
};

function toDraft(row: AdminEducationPartner): Draft {
  return {
    show: row.show_on_education_page,
    name: row.name || "",
    course_name: row.course_name || "",
    course_url: row.course_url || "",
    logo_url: row.logo_url || "",
    course_workload: row.course_workload || "",
    is_free: row.is_free === true ? "true" : row.is_free === false ? "false" : "",
    commission_note: row.commission_note || "",
  };
}

export default function AdminEducacaoContinuada() {
  const { toast } = useToast();
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [rows, setRows] = useState<AdminEducationPartner[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [saving, setSaving] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.rpc("admin_list_education_partners" as any, { p_month: month } as any);
    setLoading(false);
    if (error || !Array.isArray(data)) {
      toast({ title: "Não foi possível carregar", description: "Os parceiros de educação não estão disponíveis agora.", variant: "destructive" });
      return;
    }
    const list = data as AdminEducationPartner[];
    setRows(list);
    setDrafts(Object.fromEntries(list.map((row) => [row.code, toDraft(row)])));
  }, [month, toast]);

  useEffect(() => { void load(); }, [load]);

  const update = (code: string, patch: Partial<Draft>) =>
    setDrafts((current) => ({ ...current, [code]: { ...current[code], ...patch } }));

  const save = async (code: string) => {
    const draft = drafts[code];
    if (!draft) return;
    if (draft.course_url && !safeHttpsUrl(draft.course_url)) {
      toast({ title: "Link inválido", description: ERRORS.invalid_course_url, variant: "destructive" });
      return;
    }
    if (draft.logo_url && !safeHttpsUrl(draft.logo_url)) {
      toast({ title: "Logo inválido", description: ERRORS.invalid_logo_url, variant: "destructive" });
      return;
    }
    setSaving(code);
    const { data, error } = await supabase.rpc("admin_update_education_partner" as any, {
      p_code: code,
      p_show: draft.show,
      p_name: draft.name,
      p_course_name: draft.course_name,
      p_course_url: draft.course_url,
      p_logo_url: draft.logo_url,
      p_course_workload: draft.course_workload,
      p_is_free: draft.is_free === "" ? null : draft.is_free === "true",
      p_commission_note: draft.commission_note,
    } as any);
    setSaving(null);
    const failure = error ? "save_failed" : (data as any)?.error;
    if (failure) {
      toast({ title: "Não foi salvo", description: ERRORS[failure] || "Tente de novo em instantes.", variant: "destructive" });
      return;
    }
    toast({ title: "Salvo", description: draft.show ? "O curso aparece na página de educação continuada." : "O curso não aparece na página." });
    void load();
  };

  return (
    <div className="min-h-dvh bg-background flex flex-col">
      <Navbar />
      <div className="container mx-auto py-8 flex-1">
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-3xl font-black font-display tracking-tight text-foreground">Educação continuada (Admin)</h1>
            <p className="text-muted-foreground mt-2">
              Liga e desliga cursos de parceiros na página <Link to="/educacao-continuada" className="underline">/educacao-continuada</Link>.
              Só contamos cliques; a comissão é combinada por escrito com cada parceiro.
            </p>
          </div>
          <label className="text-sm font-bold">
            Mês dos cliques
            <input
              type="month"
              value={month}
              onChange={(event) => setMonth(event.target.value)}
              className="ml-3 rounded-lg border border-border bg-background px-3 py-2"
            />
          </label>
        </div>

        {loading ? (
          <p className="text-muted-foreground">Carregando parceiros...</p>
        ) : (
          <div className="grid gap-6 lg:grid-cols-2">
            {rows.map((row) => {
              const draft = drafts[row.code];
              if (!draft) return null;
              const id = (field: string) => `${row.code}-${field}`;
              return (
                <Card key={row.code}>
                  <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
                    <div>
                      <CardTitle className="text-lg">{row.name}</CardTitle>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <Badge variant="outline">{row.code}</Badge>
                        <Badge variant={row.show_on_education_page ? "default" : "secondary"}>
                          {row.show_on_education_page ? "Na página" : "Fora da página"}
                        </Badge>
                        <Badge variant="outline">{row.education_clicks} cliques no mês</Badge>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Switch
                        id={id("show")}
                        checked={draft.show}
                        onCheckedChange={(checked) => update(row.code, { show: checked })}
                      />
                      <Label htmlFor={id("show")}>Mostrar</Label>
                    </div>
                  </CardHeader>
                  <CardContent className="grid gap-3">
                    <div className="grid gap-1">
                      <Label htmlFor={id("name")}>Instituição</Label>
                      <Input id={id("name")} value={draft.name} onChange={(e) => update(row.code, { name: e.target.value })} />
                    </div>
                    <div className="grid gap-1">
                      <Label htmlFor={id("course")}>Nome do curso</Label>
                      <Input id={id("course")} value={draft.course_name} onChange={(e) => update(row.code, { course_name: e.target.value })} />
                    </div>
                    <div className="grid gap-1">
                      <Label htmlFor={id("url")}>Link exclusivo do curso (https://)</Label>
                      <Input id={id("url")} value={draft.course_url} placeholder="https://" onChange={(e) => update(row.code, { course_url: e.target.value })} />
                    </div>
                    <div className="grid gap-1">
                      <Label htmlFor={id("logo")}>Link do logo (https://)</Label>
                      <Input id={id("logo")} value={draft.logo_url} placeholder="https://" onChange={(e) => update(row.code, { logo_url: e.target.value })} />
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="grid gap-1">
                        <Label htmlFor={id("workload")}>Carga horária / formato</Label>
                        <Input id={id("workload")} value={draft.course_workload} placeholder="Ex.: 40 h · online" onChange={(e) => update(row.code, { course_workload: e.target.value })} />
                      </div>
                      <div className="grid gap-1">
                        <Label htmlFor={id("price")}>Valor</Label>
                        <select
                          id={id("price")}
                          value={draft.is_free}
                          onChange={(e) => update(row.code, { is_free: e.target.value as Draft["is_free"] })}
                          className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                        >
                          <option value="">Não informado</option>
                          <option value="true">Gratuito</option>
                          <option value="false">Pago</option>
                        </select>
                      </div>
                    </div>
                    <div className="grid gap-1">
                      <Label htmlFor={id("note")}>Observação da comissão (interna, não aparece no site)</Label>
                      <Textarea id={id("note")} rows={2} value={draft.commission_note} onChange={(e) => update(row.code, { commission_note: e.target.value })} />
                    </div>
                    <Button onClick={() => save(row.code)} disabled={saving === row.code}>
                      {saving === row.code ? "Salvando..." : "Salvar"}
                    </Button>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
      <Footer />
    </div>
  );
}
