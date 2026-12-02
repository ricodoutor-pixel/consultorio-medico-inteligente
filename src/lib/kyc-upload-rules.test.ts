import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  checkUploadFile,
  detectAllowedType,
  isSignupUploadKind,
  KYC_MAX_BYTES,
  withinSignupWindow,
} from "../../supabase/functions/_shared/kyc-upload-rules";
import { kycFileProblem, privateKycPathFromValue } from "@/lib/kyc-docs";

const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]);
const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
const webp = new TextEncoder().encode("RIFF....WEBPVP8 ");
const exe = new Uint8Array([0x4d, 0x5a, 0x90, 0]);
const uid = "0b0e6c8e-1111-4222-8333-444455556666";

describe("envio de documentos do médico pelo servidor", () => {
  it("aceita só PDF, JPG e PNG pelo conteúdo do arquivo", () => {
    expect(detectAllowedType(pdf)?.ext).toBe("pdf");
    expect(detectAllowedType(jpg)?.ext).toBe("jpg");
    expect(detectAllowedType(png)?.ext).toBe("png");
    expect(detectAllowedType(webp)).toBeNull();
    expect(detectAllowedType(exe)).toBeNull();
    expect(checkUploadFile("crm_front", exe)).toMatchObject({ ok: false, status: 415 });
  });

  it("recusa acima de 10 MB e PDF como foto de perfil", () => {
    const big = new Uint8Array(KYC_MAX_BYTES + 1);
    big.set(pdf);
    expect(checkUploadFile("crm_front", big)).toMatchObject({ ok: false, status: 413 });
    expect(checkUploadFile("avatar", pdf)).toMatchObject({ ok: false, status: 415 });
    expect(checkUploadFile("avatar", png)).toMatchObject({ ok: true });
  });

  it("só tipos de documento conhecidos e janela de 30 min após o cadastro", () => {
    expect(isSignupUploadKind("crm_front")).toBe(true);
    expect(isSignupUploadKind("vip_receipt")).toBe(false);
    expect(isSignupUploadKind("../x")).toBe(false);
    const now = Date.parse("2026-12-02T12:00:00Z");
    expect(withinSignupWindow("2026-12-02T11:45:00Z", now)).toBe(true);
    expect(withinSignupWindow("2026-12-02T11:20:00Z", now)).toBe(false);
    expect(withinSignupWindow(null, now)).toBe(false);
  });

  it("documento da pasta privada nunca vira link público: vira caminho para link temporário", () => {
    expect(privateKycPathFromValue(`https://x.supabase.co/storage/v1/object/public/doctor-kyc-documents/${uid}/signature.png`)).toBe(`${uid}/signature.png`);
    expect(privateKycPathFromValue(`${uid}/icp_brasil.jpg`)).toBe(`${uid}/icp_brasil.jpg`);
    expect(privateKycPathFromValue(`https://x.supabase.co/storage/v1/object/public/avatars/${uid}/a.png`)).toBeNull();
    expect(privateKycPathFromValue("data:image/png;base64,AAA")).toBeNull();
    for (const f of [
      "src/pages/CadastroProfissional.tsx",
      "src/pages/ConfiguracoesMedico.tsx",
      "src/pages/AtualizarDocumentosMedico.tsx",
      "src/components/doctor/DoctorProfileSettings.tsx",
    ]) {
      expect(readFileSync(f, "utf8"), f).not.toMatch(/from\((KYC_BUCKET|["']doctor-kyc-documents["'])\)\s*\.getPublicUrl/);
    }
  });

  it("navegador avisa antes de enviar formato ou tamanho errado", () => {
    const f = (name: string, type: string, size = 10) => ({ name, type, size }) as File;
    expect(kycFileProblem(f("a.pdf", "application/pdf"))).toBeNull();
    expect(kycFileProblem(f("a.heic", "image/heic"))).toMatch(/PDF, JPG ou PNG/);
    expect(kycFileProblem(f("a.pdf", "application/pdf", KYC_MAX_BYTES + 1))).toMatch(/10 MB/);
    expect(kycFileProblem(f("a.pdf", "application/pdf"), true)).toMatch(/JPG ou PNG/);
  });
});
