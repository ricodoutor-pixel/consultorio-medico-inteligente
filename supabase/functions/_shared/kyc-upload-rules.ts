// Regras do envio de documentos do médico pelo servidor (02/12/2026, aprovado pelo Dr. Edilson).
// - Só PDF, JPG e PNG, conferidos pelo conteúdo do arquivo (não pelo nome), até 10 MB.
// - Documentos vão para a pasta privada doctor-kyc-documents/<id do médico>/; abrem só por link temporário.
// - A foto de perfil (vitrine) vai para "avatars", como antes, e aceita só JPG/PNG.

export const KYC_PRIVATE_BUCKET = "doctor-kyc-documents";
export const KYC_MAX_BYTES = 10 * 1024 * 1024;
export const SIGNUP_WINDOW_MS = 30 * 60 * 1000;

export const SIGNUP_KYC_KINDS = [
  "crm_front",
  "crm_back",
  "id_front",
  "id_back",
  "cpf_doc",
  "address_proof",
  "selfie",
  "cfm_print",
  "icp_brasil",
  "passport_signature",
  "stay_stamp",
  "intl_license",
] as const;
export type SignupKycKind = (typeof SIGNUP_KYC_KINDS)[number];
/** "avatar" = foto de perfil pública da vitrine (não é documento). */
export type SignupUploadKind = SignupKycKind | "avatar";

export function isSignupUploadKind(kind: unknown): kind is SignupUploadKind {
  return kind === "avatar" || (SIGNUP_KYC_KINDS as readonly string[]).includes(String(kind));
}

export type AllowedFile = { ext: "pdf" | "jpg" | "png"; mime: "application/pdf" | "image/jpeg" | "image/png" };

/** Tipo real pelo conteúdo (assinatura dos primeiros bytes). */
export function detectAllowedType(bytes: Uint8Array): AllowedFile | null {
  if (bytes.length >= 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d) {
    return { ext: "pdf", mime: "application/pdf" };
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: "jpg", mime: "image/jpeg" };
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) {
    return { ext: "png", mime: "image/png" };
  }
  return null;
}

export type FileCheck = { ok: true; type: AllowedFile } | { ok: false; status: number; error: string };

export function checkUploadFile(kind: SignupUploadKind, bytes: Uint8Array): FileCheck {
  if (bytes.length === 0) return { ok: false, status: 400, error: "Arquivo vazio." };
  if (bytes.length > KYC_MAX_BYTES) return { ok: false, status: 413, error: "Arquivo acima de 10 MB." };
  const type = detectAllowedType(bytes);
  if (!type) return { ok: false, status: 415, error: "Envie apenas PDF, JPG ou PNG." };
  if (kind === "avatar" && type.ext === "pdf") return { ok: false, status: 415, error: "A foto de perfil deve ser JPG ou PNG." };
  return { ok: true, type };
}

export function kycStoragePath(userId: string, kind: SignupKycKind, ext: string): string {
  return `${userId}/${kind}.${ext}`;
}

/** Janela de cadastro sem sessão (mesma regra do register_new_doctor): conta criada há menos de 30 min. */
export function withinSignupWindow(createdAt: string | null | undefined, nowMs = Date.now()): boolean {
  const t = createdAt ? Date.parse(createdAt) : NaN;
  return Number.isFinite(t) && nowMs - t >= -60_000 && nowMs - t <= SIGNUP_WINDOW_MS;
}
