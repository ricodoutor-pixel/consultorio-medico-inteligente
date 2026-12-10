import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { isMasterAdminEmail } from "@/lib/admin-auth";
import { computePharmacyCompletion } from "@/lib/pharmacy-onboarding";

export interface LojistaProfile {
  id: string;
  vendorId?: string;
  role: string; // 'lojista' ou 'dispensario'
  company_name?: string;
  trade_name?: string;
  cnpj?: string;
  anvisa_auth?: string;
  farmaceutico_nome?: string;
  crf_numero?: string;
  crf_uf?: string;
  crf?: string;
  city?: string;
  state?: string;
  whatsapp?: string;
  kyc_status?: string;
  kyc_rejection_reason?: string | null;
  is_verified?: boolean;
  is_approved?: boolean;
}

export interface DashboardMetrics {
  demand: any[];
  terpenes: any[];
  orders: any[];
  products: any[];
}

const DOC_URL_COLUMNS: Record<string, string> = {
  foto_fachada: "fachada_foto_url",
  logo_empresa: "logo_url",
  contrato_social_pdf: "contrato_social_url",
  alvara_sanitario: "afe_doc_url",
  crf_responsavel: "crf_doc_url",
};

export function useLojista() {
  const [session, setSession] = useState<any>(null);
  const [profile, setProfile] = useState<LojistaProfile | null>(null);
  const [metrics, setMetrics] = useState<DashboardMetrics>({ demand: [], terpenes: [], orders: [], products: [] });
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [kycDocs, setKycDocs] = useState<Record<string, string>>({});

  useEffect(() => {
    loadLojistaData();
  }, []);

  const loadLojistaData = async () => {
    try {
      setLoading(true);
      setAuthError(null);
      const { data: { user }, error: userError } = await supabase.auth.getUser();

      if (userError || !user) {
        setAuthError("Não autenticado");
        setLoading(false);
        return;
      }
      setSession({ user });

      const [profileRes, vendorRes] = await Promise.all([
        (supabase as any).from("profiles").select("*").eq("id", user.id).maybeSingle(),
        (supabase as any).from("vendors").select("*").eq("user_id", user.id).maybeSingle(),
      ]);

      const prof = profileRes.data as any;
      const vendor = vendorRes.data as any;
      const isMaster = isMasterAdminEmail(user.email);
      const hasPharmacyRole =
        prof?.user_type === "lojista" ||
        prof?.user_type === "dispensario" ||
        prof?.user_type === "vendor" ||
        prof?.user_type === "pharmacy";

      if (!isMaster && !vendor && !hasPharmacyRole) {
        setAuthError("Acesso Negado: Seu perfil não possui permissão de farmácia/lojista.");
        setLoading(false);
        return;
      }

      // Carrega documentos reais do registro vendor no banco
      const dbDocs: Record<string, string> = {
        ...((vendor?.kyc_documents && typeof vendor.kyc_documents === "object") ? vendor.kyc_documents : {}),
      };
      if (vendor?.fachada_foto_url && !dbDocs.foto_fachada) dbDocs.foto_fachada = vendor.fachada_foto_url;
      if (vendor?.logo_url && !dbDocs.logo_empresa) dbDocs.logo_empresa = vendor.logo_url;
      if (vendor?.contrato_social_url && !dbDocs.contrato_social_pdf) dbDocs.contrato_social_pdf = vendor.contrato_social_url;
      if (vendor?.afe_doc_url && !dbDocs.alvara_sanitario) dbDocs.alvara_sanitario = vendor.afe_doc_url;
      if (vendor?.crf_doc_url && !dbDocs.crf_responsavel) dbDocs.crf_responsavel = vendor.crf_doc_url;

      setKycDocs(dbDocs);

      const endereco = (vendor?.endereco_completo && typeof vendor.endereco_completo === "object")
        ? vendor.endereco_completo
        : {};
      const isApproved = vendor
        ? Boolean(vendor.is_kyc_approved && vendor.is_active)
        : isMaster;

      setProfile({
        id: user.id,
        vendorId: vendor?.id,
        role: prof?.user_type || "lojista",
        company_name: vendor?.store_name || vendor?.nome_fantasia || vendor?.razao_social || prof?.company_name || prof?.full_name || "Minha Farmácia",
        trade_name: vendor?.nome_fantasia || vendor?.store_name || "Minha Farmácia",
        cnpj: vendor?.cnpj || prof?.cnpj || "",
        anvisa_auth: vendor?.anvisa_afe || "",
        farmaceutico_nome: vendor?.responsavel_tecnico || "",
        crf_numero: vendor?.crf_numero || "",
        crf_uf: vendor?.crf_uf || endereco.uf || "SP",
        crf: vendor?.crf_numero ? `${vendor?.responsavel_tecnico || ""} — CRF/${vendor?.crf_uf || ""} ${vendor.crf_numero}`.trim() : "",
        city: endereco.cidade || prof?.city || "",
        state: endereco.uf || prof?.state || "",
        whatsapp: vendor?.telefone_whatsapp || prof?.phone || "",
        kyc_status: vendor?.kyc_status || (isApproved ? "approved" : "pending_docs"),
        kyc_rejection_reason: vendor?.kyc_rejection_reason || null,
        is_verified: isApproved,
        is_approved: isApproved,
      });

      const [productsRes, ordersRes] = await Promise.all([
        (supabase as any).from("products").select("*").eq("vendor_id", user.id).order("created_at", { ascending: false }),
        (supabase as any).from("b2b_orders").select("*").eq("lojista_id", user.id).order("created_at", { ascending: false }),
      ]);

      setMetrics({
        products: productsRes.data || [],
        orders: ordersRes.data || [],
        demand: [],
        terpenes: [],
      });
    } catch (e: any) {
      console.error(e);
      setAuthError("Erro interno ao carregar painel.");
    } finally {
      setLoading(false);
    }
  };

  const uploadKycDoc = async (kind: string, file: File) => {
    if (!profile?.id) throw new Error("Usuário não logado");

    const ext = (file.name.split(".").pop() || "pdf").toLowerCase();
    const path = `${profile.id}/${kind}.${ext}`;
    const { error: upErr } = await supabase.storage
      .from("pharmacy-kyc-documents")
      .upload(path, file, { upsert: true });
    if (upErr) {
      throw new Error(`Falha ao enviar arquivo: ${upErr.message}`);
    }

    const updatedDocs = { ...kycDocs, [kind]: path };
    setKycDocs(updatedDocs);

    if (profile.vendorId) {
      const completion = computePharmacyCompletion({
        farmaceuticoNome: profile.farmaceutico_nome,
        crfNumero: profile.crf_numero,
        anvisaAfe: profile.anvisa_auth,
        kycDocs: updatedDocs,
      });
      const patch: Record<string, unknown> = {
        kyc_documents: updatedDocs,
        updated_at: new Date().toISOString(),
      };
      if (DOC_URL_COLUMNS[kind]) patch[DOC_URL_COLUMNS[kind]] = path;
      if (!profile.is_approved) {
        patch.kyc_status = completion.isComplete ? "pending" : "pending_docs";
      }
      const { error: dbErr } = await (supabase as any)
        .from("vendors")
        .update(patch)
        .eq("id", profile.vendorId);
      if (dbErr) throw new Error(`Arquivo salvo, mas erro ao atualizar cadastro: ${dbErr.message}`);
      setProfile((prev) => prev ? { ...prev, kyc_status: String(patch.kyc_status || prev.kyc_status) } : prev);
    }

    return path;
  };

  const saveStep2Details = async (details: {
    farmaceutico_nome: string;
    crf_numero: string;
    crf_uf: string;
    anvisa_afe: string;
  }) => {
    if (!profile?.vendorId) throw new Error("Cadastro da farmácia não encontrado.");

    const completion = computePharmacyCompletion({
      farmaceuticoNome: details.farmaceutico_nome,
      crfNumero: details.crf_numero,
      anvisaAfe: details.anvisa_afe,
      kycDocs,
    });

    const nextStatus = profile.is_approved
      ? "approved"
      : completion.isComplete
      ? "pending"
      : "pending_docs";

    const { error } = await (supabase as any)
      .from("vendors")
      .update({
        responsavel_tecnico: details.farmaceutico_nome.trim(),
        crf_numero: details.crf_numero.trim(),
        crf_uf: details.crf_uf.trim().toUpperCase(),
        anvisa_afe: details.anvisa_afe.trim(),
        kyc_status: nextStatus,
        updated_at: new Date().toISOString(),
      })
      .eq("id", profile.vendorId);

    if (error) throw error;

    setProfile((prev) =>
      prev
        ? {
            ...prev,
            farmaceutico_nome: details.farmaceutico_nome.trim(),
            crf_numero: details.crf_numero.trim(),
            crf_uf: details.crf_uf.trim().toUpperCase(),
            anvisa_auth: details.anvisa_afe.trim(),
            crf: details.crf_numero.trim()
              ? `${details.farmaceutico_nome.trim()} — CRF/${details.crf_uf.trim().toUpperCase()} ${details.crf_numero.trim()}`
              : prev.crf,
            kyc_status: nextStatus,
          }
        : prev,
    );
  };

  const addProduct = async (productData: any) => {
    if (!session?.user?.id) throw new Error("Usuário não logado");

    const descriptionWithProportion = `Proporção: ${productData.proportion || "N/A"}`;

    const { data, error } = await supabase
      .from("products" as any)
      .insert([{
        vendor_id: session.user.id,
        name: productData.name,
        description: descriptionWithProportion,
        price: Number(productData.price) || 0,
        stock: Number(productData.stock) || 0,
        category: "Óleo",
        is_active: false,
      }])
      .select()
      .single();

    if (error) throw error;

    setMetrics((prev) => ({
      ...prev,
      products: [data, ...prev.products],
    }));

    return data;
  };

  return {
    session,
    profile,
    metrics,
    loading,
    authError,
    kycDocs,
    uploadKycDoc,
    saveStep2Details,
    addProduct,
    refreshData: loadLojistaData,
  };
}
