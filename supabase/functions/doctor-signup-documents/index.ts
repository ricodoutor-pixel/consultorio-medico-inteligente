// Envio dos documentos do médico pelo servidor (02/12/2026, aprovado pelo Dr. Edilson).
// Funciona com ou sem sessão (com a confirmação de e-mail ligada, o cadastro termina sem sessão).
//
// Quem pode enviar:
//  - o próprio médico logado (token dele, mesmo id); ou
//  - logo após o cadastro, sem sessão: conta de médico criada há menos de 30 min (mesma regra do
//    register_new_doctor). Nesse modo nunca substitui um documento já registrado.
// Arquivos: só PDF, JPG e PNG (conferidos pelo conteúdo), até 10 MB.
// Documentos ficam na pasta PRIVADA doctor-kyc-documents/<id>/ e só abrem por link temporário de
// 10 minutos (médico dono ou admin). A foto de perfil da vitrine continua em "avatars" (pública).
import { createClient } from "npm:@supabase/supabase-js@2.49.1";
import { getCorsHeaders } from "../_shared/cors.ts";
import {
  checkUploadFile,
  isSignupUploadKind,
  KYC_MAX_BYTES,
  KYC_PRIVATE_BUCKET,
  kycStoragePath,
  withinSignupWindow,
} from "../_shared/kyc-upload-rules.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  const cors = getCorsHeaders(req);
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, error: "Método não permitido." }, 405);

  const declared = Number(req.headers.get("content-length") || 0);
  if (declared > KYC_MAX_BYTES + 64 * 1024) return json({ ok: false, error: "Arquivo acima de 10 MB." }, 413);

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return json({ ok: false, error: "Envio inválido." }, 400);
  }
  const userId = String(form.get("user_id") || "");
  const kind = form.get("kind");
  const file = form.get("file");
  if (!UUID.test(userId) || !isSignupUploadKind(kind) || !(file instanceof File)) {
    return json({ ok: false, error: "Dados do envio incompletos." }, 400);
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const check = checkUploadFile(kind, bytes);
  if (!check.ok) return json({ ok: false, error: check.error }, check.status);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Quem está enviando?
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  let selfSession = false;
  if (token) {
    const { data } = await admin.auth.getUser(token).catch(() => ({ data: { user: null } }));
    selfSession = data?.user?.id === userId;
  }
  if (!selfSession) {
    const { data, error } = await admin.auth.admin.getUserById(userId);
    const target = data?.user;
    if (error || !target) return json({ ok: false, error: "Cadastro não encontrado." }, 404);
    const role = String(target.user_metadata?.role || target.user_metadata?.signup_role || "");
    if (role !== "doctor" || !withinSignupWindow(target.created_at)) {
      return json({ ok: false, error: "Faça login para enviar documentos." }, 403);
    }
  }

  // Foto de perfil (vitrine): bucket público "avatars", como antes.
  if (kind === "avatar") {
    if (!selfSession) {
      const { data: existing } = await admin.storage.from("avatars").list(userId, { limit: 10 });
      if ((existing?.length ?? 0) >= 3) return json({ ok: false, error: "Limite de fotos atingido." }, 429);
    }
    const path = `${userId}/perfil_${Date.now()}.${check.type.ext}`;
    const { error } = await admin.storage.from("avatars").upload(path, bytes, { contentType: check.type.mime, upsert: false });
    if (error) return json({ ok: false, error: "Falha ao salvar a foto." }, 500);
    const url = admin.storage.from("avatars").getPublicUrl(path).data.publicUrl;
    return json({ ok: true, kind, url });
  }

  // Documento: pasta privada; sem sessão nunca substitui o que já foi registrado.
  const { data: row } = await admin
    .from("doctor_kyc_documents")
    .select("id, verification_status")
    .eq("doctor_user_id", userId)
    .eq("document_kind", kind)
    .maybeSingle();
  if (row && !selfSession) return json({ ok: false, error: "Documento já enviado. Faça login para substituir." }, 409);
  // Logado, o médico pode substituir o próprio documento; ele volta para análise ("pending").

  const path = kycStoragePath(userId, kind, check.type.ext);
  const { error: upErr } = await admin.storage
    .from(KYC_PRIVATE_BUCKET)
    .upload(path, bytes, { contentType: check.type.mime, upsert: true });
  if (upErr) return json({ ok: false, error: "Falha ao salvar o documento." }, 500);

  const { error: rowErr } = await admin.from("doctor_kyc_documents").upsert(
    {
      doctor_user_id: userId,
      document_kind: kind,
      storage_path: path,
      mime_type: check.type.mime,
      size_bytes: bytes.length,
      verification_status: "pending",
      updated_at: new Date().toISOString(),
    },
    { onConflict: "doctor_user_id,document_kind" },
  );
  if (rowErr) return json({ ok: false, error: "Documento salvo, mas o registro falhou." }, 500);

  // Assinatura: guarda o caminho privado (as telas abrem por link temporário).
  if (kind === "icp_brasil") {
    await Promise.all([
      admin.from("doctors").update({ signature_url: path }).eq("user_id", userId),
      admin.from("profiles").update({ signature_url: path }).eq("id", userId),
    ]).catch(() => undefined);
  }

  return json({ ok: true, kind, path });
});
