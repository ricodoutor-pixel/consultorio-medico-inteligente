import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import {
  Building2,
  CheckCircle2,
  ShieldCheck,
  FileText,
  ArrowRight,
  Loader2,
  Clock,
  Lock,
} from "lucide-react";
import {
  normalizeVendorCategory,
  VENDOR_CATEGORY_LABELS,
  type VendorCategory,
} from "@/lib/pharmacy-kyc-docs";
import {
  formatCnpj,
  PHARMACY_TERMS_FULL_TEXT,
  PHARMACY_TERMS_SECTIONS,
  PHARMACY_TERMS_TITLE,
  PHARMACY_TERMS_VERSION,
  sha256Hex,
} from "@/lib/pharmacy-onboarding";
import { UFS } from "@/lib/clinic-route";

const CATEGORY_INFO: Record<VendorCategory, { emoji: string; desc: string }> = {
  farmacia: { emoji: "💊", desc: "Farmácias e drogarias" },
  importador: { emoji: "🌎", desc: "Empresas importadoras (RDC 660)" },
  associacao: { emoji: "🤝", desc: "Associações de pacientes" },
};

export default function CadastroFarmacia() {
  const { toast } = useToast();
  const navigate = useNavigate();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [agreedTerms, setAgreedTerms] = useState(false);
  const [category, setCategory] = useState<VendorCategory>(() =>
    normalizeVendorCategory(new URLSearchParams(window.location.search).get("categoria")),
  );
  const [authUser, setAuthUser] = useState<{ id: string; email?: string } | null | undefined>(undefined);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      setAuthUser(data.user ? { id: data.user.id, email: data.user.email ?? undefined } : null);
    });
  }, []);

  // Etapa 1 (1 minuto, sem CPF, sem data de nascimento e sem documentos)
  const [formData, setFormData] = useState({
    nome_farmacia: "",
    cnpj: "",
    city: "",
    state: "SP",
    responsavel_nome: "",
    whatsapp: "",
    email: "",
    password: "",
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const nomeFarmacia = formData.nome_farmacia.trim();
    const cnpjDigits = formData.cnpj.replace(/\D/g, "");
    const city = formData.city.trim();
    const state = formData.state.trim().toUpperCase();
    const responsavel = formData.responsavel_nome.trim();
    const whatsappDigits = formData.whatsapp.replace(/\D/g, "");

    if (nomeFarmacia.length < 2) {
      toast({ title: "Informe o nome da farmácia", variant: "destructive" });
      return;
    }
    if (cnpjDigits.length !== 14) {
      toast({ title: "CNPJ inválido", description: "Informe os 14 dígitos do CNPJ.", variant: "destructive" });
      return;
    }
    if (!city || state.length !== 2) {
      toast({ title: "Informe cidade e UF", variant: "destructive" });
      return;
    }
    if (responsavel.length < 3) {
      toast({ title: "Informe o nome do responsável", variant: "destructive" });
      return;
    }
    if (whatsappDigits.length < 10 || whatsappDigits.length > 13) {
      toast({ title: "WhatsApp inválido", description: "Informe DDD + número.", variant: "destructive" });
      return;
    }
    if (!authUser) {
      if (!formData.email.includes("@")) {
        toast({ title: "Informe um e-mail válido", variant: "destructive" });
        return;
      }
      if (formData.password.length < 6) {
        toast({ title: "Senha muito curta", description: "Use pelo menos 6 caracteres.", variant: "destructive" });
        return;
      }
    }
    if (!agreedTerms) {
      toast({
        title: "Aceite o Termo da Farmácia",
        description: "Marque a caixa de aceite do Termo de Parceria, LGPD e conformidade ANVISA.",
        variant: "destructive",
      });
      return;
    }

    setIsSubmitting(true);
    try {
      let userId = authUser?.id ?? null;

      if (!userId) {
        const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
          email: formData.email.trim().toLowerCase(),
          password: formData.password,
          options: {
            data: {
              full_name: responsavel,
              user_type: "lojista",
              phone: whatsappDigits,
              company_name: nomeFarmacia,
              cnpj: formatCnpj(cnpjDigits),
            },
          },
        });
        if (signUpError) {
          const msg = /already registered/i.test(signUpError.message)
            ? "Este e-mail já tem conta. Clique em 'Já tenho cadastro' para entrar."
            : signUpError.message;
          throw new Error(msg);
        }
        userId = signUpData.user?.id ?? null;
        if (!userId) throw new Error("Não foi possível criar a conta. Tente novamente.");

        // Garante sessão ativa se o provedor exigir signIn explícito
        if (!signUpData.session) {
          const { data: signInData } = await supabase.auth.signInWithPassword({
            email: formData.email.trim().toLowerCase(),
            password: formData.password,
          });
          if (!signInData.session) {
            throw new Error("Conta criada! Confirme seu e-mail e entre pelo botão 'Já tenho cadastro'.");
          }
        }
      }

      // Atualiza perfil como lojista (melhor esforço, não bloqueia)
      await (supabase as any)
        .from("profiles")
        .update({
          user_type: "lojista",
          full_name: responsavel,
          phone: whatsappDigits,
        })
        .eq("id", userId);

      const formattedCnpj = formatCnpj(cnpjDigits);

      // Verifica se já existe registro em vendors para este usuário
      const { data: existingVendor } = await (supabase as any)
        .from("vendors")
        .select("id")
        .eq("user_id", userId)
        .maybeSingle();

      const vendorPayload = {
        user_id: userId,
        vendor_category: category,
        store_name: nomeFarmacia,
        nome_fantasia: nomeFarmacia,
        razao_social: nomeFarmacia,
        cnpj: formattedCnpj,
        responsavel_tecnico: responsavel,
        telefone_whatsapp: whatsappDigits,
        endereco_completo: {
          cidade: city,
          uf: state,
        },
        store_description: `${VENDOR_CATEGORY_LABELS[category]} parceira em ${city}/${state}.`,
        is_active: false,
        is_kyc_approved: false,
        kyc_status: "pending_docs",
      };

      let vendorId: string | null = existingVendor?.id ?? null;
      if (vendorId) {
        const { error: updErr } = await (supabase as any)
          .from("vendors")
          .update(vendorPayload)
          .eq("id", vendorId);
        if (updErr) throw updErr;
      } else {
        const { data: insVendor, error: insErr } = await (supabase as any)
          .from("vendors")
          .insert({ ...vendorPayload, kyc_documents: {} })
          .select("id")
          .single();
        if (insErr) throw insErr;
        vendorId = insVendor?.id ?? null;
      }

      // Grava aceite do Termo próprio da Farmácia com hash SHA-256
      const termHash = await sha256Hex(PHARMACY_TERMS_FULL_TEXT);
      await (supabase as any).from("vendor_terms_consents").insert({
        user_id: userId,
        vendor_id: vendorId,
        cnpj: formattedCnpj,
        signer_name: responsavel,
        signer_doc: formattedCnpj,
        term_version: PHARMACY_TERMS_VERSION,
        term_hash: termHash,
        accepted_data_truthfulness: true,
        accepted_regulatory: true,
        accepted_liability: true,
        accepted_fees: true,
        user_agent: typeof navigator !== "undefined" ? navigator.userAgent : null,
        accepted_at: new Date().toISOString(),
      });

      toast({
        title: "Etapa 1 concluída! Bem-vinda à Planta y Raiz",
        description: "Agora complete os documentos no painel (Etapa 2) para aprovação na vitrine.",
      });
      navigate("/lojistas?etapa=2");
    } catch (err: any) {
      toast({
        title: "Não foi possível concluir o cadastro",
        description: err?.message || "Verifique os dados e tente novamente.",
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh bg-background flex flex-col">
      <Navbar />

      <main className="flex-1 container mx-auto max-w-3xl px-4 pt-24 pb-20 space-y-6">
        <div className="space-y-3 text-center">
          <Badge variant="outline" className="bg-emerald-500/10 text-emerald-500 border-emerald-500/30 font-semibold">
            Cadastro Gratuito · Etapa 1 de 2 (~1 minuto)
          </Badge>
          <h1 className="text-3xl md:text-4xl font-display font-black text-foreground tracking-tight">
            Cadastre sua Farmácia na Planta y Raiz
          </h1>
          <p className="text-sm md:text-base text-muted-foreground max-w-xl mx-auto">
            Entre agora em 1 minuto — sem CPF, sem data de nascimento e sem documentos nesta tela.
            Os documentos sanitários (CRF, AFE/Alvará, fachada, logomarca e contrato social) você envia depois no painel.
          </p>
          <div className="flex items-center justify-center gap-4 text-xs text-muted-foreground pt-1 flex-wrap">
            <span className="inline-flex items-center gap-1.5 text-emerald-500 font-semibold">
              <CheckCircle2 size={14} /> Etapa 1: Dados básicos (40%)
            </span>
            <span>→</span>
            <span className="inline-flex items-center gap-1.5">
              <Clock size={14} /> Etapa 2: Documentos no painel (100%)
            </span>
            <span>→</span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck size={14} /> Aprovação e vitrine
            </span>
          </div>
        </div>

        <Card className="border-border/60 shadow-lg">
          <CardHeader className="pb-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <CardTitle className="text-lg flex items-center gap-2">
                  <Building2 className="h-5 w-5 text-primary" />
                  Dados de entrada da farmácia
                </CardTitle>
                <CardDescription>
                  Cadastro gratuito · Você só aparece na vitrine após aprovação do administrador.
                </CardDescription>
              </div>
              <Button variant="ghost" size="sm" asChild className="text-xs text-primary">
                <Link to="/login?redirect=%2Flojistas">Já tenho cadastro →</Link>
              </Button>
            </div>
          </CardHeader>

          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-5">
              {/* Categoria */}
              <div className="space-y-2">
                <Label className="text-xs uppercase tracking-wider text-muted-foreground">Tipo de estabelecimento</Label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(["farmacia", "importador", "associacao"] as VendorCategory[]).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={`p-3 rounded-xl border text-left transition-all ${
                        category === cat
                          ? "border-primary bg-primary/10 text-foreground"
                          : "border-border/60 bg-card hover:border-primary/40 text-muted-foreground"
                      }`}
                    >
                      <div className="font-bold text-sm flex items-center gap-1.5">
                        <span>{CATEGORY_INFO[cat].emoji}</span>
                        <span>{VENDOR_CATEGORY_LABELS[cat]}</span>
                      </div>
                      <p className="text-[11px] opacity-80 mt-0.5">{CATEGORY_INFO[cat].desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="farmacia-nome">Nome da farmácia *</Label>
                  <Input
                    id="farmacia-nome"
                    required
                    placeholder="Ex.: Farmácia Vida Natural"
                    value={formData.nome_farmacia}
                    onChange={(e) => setFormData((p) => ({ ...p, nome_farmacia: e.target.value }))}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="farmacia-cnpj">CNPJ *</Label>
                  <Input
                    id="farmacia-cnpj"
                    required
                    inputMode="numeric"
                    placeholder="00.000.000/0001-00"
                    value={formData.cnpj}
                    onChange={(e) => setFormData((p) => ({ ...p, cnpj: formatCnpj(e.target.value) }))}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="farmacia-whatsapp">WhatsApp com DDD *</Label>
                  <Input
                    id="farmacia-whatsapp"
                    required
                    type="tel"
                    placeholder="(11) 99999-9999"
                    value={formData.whatsapp}
                    onChange={(e) => setFormData((p) => ({ ...p, whatsapp: e.target.value }))}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="farmacia-cidade">Cidade *</Label>
                  <Input
                    id="farmacia-cidade"
                    required
                    placeholder="Ex.: São Paulo"
                    value={formData.city}
                    onChange={(e) => setFormData((p) => ({ ...p, city: e.target.value }))}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="farmacia-uf">Estado (UF) *</Label>
                  <select
                    id="farmacia-uf"
                    required
                    value={formData.state}
                    onChange={(e) => setFormData((p) => ({ ...p, state: e.target.value }))}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {UFS.map((uf) => (
                      <option key={uf} value={uf}>
                        {uf}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="farmacia-resp">Nome do responsável *</Label>
                  <Input
                    id="farmacia-resp"
                    required
                    placeholder="Nome completo de quem responde pela farmácia"
                    value={formData.responsavel_nome}
                    onChange={(e) => setFormData((p) => ({ ...p, responsavel_nome: e.target.value }))}
                  />
                </div>

                {authUser ? (
                  <div className="sm:col-span-2 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs text-muted-foreground">
                    Conectado como <strong className="text-foreground">{authUser.email}</strong>. Este cadastro será vinculado à sua conta.
                  </div>
                ) : (
                  <>
                    <div className="space-y-1.5">
                      <Label htmlFor="farmacia-email">E-mail de acesso *</Label>
                      <Input
                        id="farmacia-email"
                        required
                        type="email"
                        autoComplete="email"
                        placeholder="contato@suafarmacia.com.br"
                        value={formData.email}
                        onChange={(e) => setFormData((p) => ({ ...p, email: e.target.value }))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="farmacia-senha">Criar senha *</Label>
                      <Input
                        id="farmacia-senha"
                        required
                        type="password"
                        minLength={6}
                        autoComplete="new-password"
                        placeholder="Mínimo 6 caracteres"
                        value={formData.password}
                        onChange={(e) => setFormData((p) => ({ ...p, password: e.target.value }))}
                      />
                    </div>
                  </>
                )}
              </div>

              {/* Termo próprio da Farmácia (Parceria + LGPD + RDC 327/2019 e RDC 660/2022) */}
              <div className="rounded-xl border border-border bg-muted/30 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
                    <FileText size={16} className="text-primary" />
                    {PHARMACY_TERMS_TITLE}
                  </h2>
                  <span className="text-[10px] font-mono text-muted-foreground">{PHARMACY_TERMS_VERSION}</span>
                </div>
                <div className="max-h-44 overflow-y-auto pr-2 space-y-2.5 text-xs text-muted-foreground leading-relaxed">
                  {PHARMACY_TERMS_SECTIONS.map((sec) => (
                    <div key={sec.title}>
                      <p className="font-semibold text-foreground">{sec.title}</p>
                      <p>{sec.body}</p>
                    </div>
                  ))}
                </div>
                <label className="flex items-start gap-2.5 pt-2 border-t border-border/60 cursor-pointer">
                  <Checkbox
                    id="pharmacy-terms-check"
                    checked={agreedTerms}
                    onCheckedChange={(v) => setAgreedTerms(Boolean(v))}
                    className="mt-0.5"
                  />
                  <span className="text-xs text-foreground leading-snug">
                    Li e aceito o <strong>Termo de Parceria para Farmácias</strong>, a <strong>LGPD</strong> e as regras da{" "}
                    <strong>ANVISA (RDC 327/2019 e RDC 660/2022)</strong>, comprometendo-me a não fazer publicidade de produtos de cannabis ao público geral e a dispensar exclusivamente mediante receita médica válida.
                  </span>
                </label>
              </div>

              <Button
                type="submit"
                disabled={isSubmitting}
                className="w-full h-12 font-black text-base rounded-xl gap-2"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Criando acesso da farmácia...
                  </>
                ) : (
                  <>
                    Entrar no painel da farmácia <ArrowRight size={18} />
                  </>
                )}
              </Button>

              <p className="text-[11px] text-center text-muted-foreground flex items-center justify-center gap-1.5">
                <Lock size={12} /> Sem taxa de adesão · Sem CPF pessoal · Documentos enviados na Etapa 2 dentro do painel.
              </p>
            </form>
          </CardContent>
        </Card>

        <div className="text-center text-xs text-muted-foreground">
          Quer entender antes o que a farmácia ganha e as regras da Anvisa?{" "}
          <Link to="/farmacias-parceiras" className="text-primary font-semibold underline">
            Ver página para Farmácias Parceiras
          </Link>
        </div>
      </main>

      <Footer />
    </div>
  );
}
