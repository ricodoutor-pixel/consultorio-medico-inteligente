import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = (path: string) => readFileSync(path, "utf8");

describe("consultas compatíveis com as colunas reais de perfil", () => {
  it("lista receitas da farmácia sem exigir profiles.email", () => {
    const code = source("src/hooks/useFarmaciaVirtual.ts");
    expect(code).toContain("profiles!prescriptions_patient_id_fkey(full_name)");
    expect(code).not.toContain("profiles!prescriptions_patient_id_fkey(full_name, email)");
  });

  it("carrega médicos para convites sem exigir profiles.email", () => {
    const code = source("supabase/functions/admin-send-invites/index.ts");
    expect(code).toContain("profiles:user_id(full_name)");
    expect(code).toContain("supabase.auth.admin.getUserById(doc.user_id)");
    expect(code).not.toContain("profiles:user_id(full_name, email)");
  });

  it("obtém o e-mail de boas-vindas da conta autenticada", () => {
    const code = source("supabase/functions/mercadopago-webhook/index.ts");
    expect(code).toContain('select("full_name, phone")');
    expect(code).toContain("supabase.auth.admin.getUserById(planUserId)");
    expect(code).not.toContain('select("full_name, phone, email")');
  });

  it("não consulta profiles.email na triagem nem na renovação", () => {
    expect(source("src/pages/QuizTriagem.tsx")).not.toContain('select("full_name, whatsapp, email")');
    const renewal = source("supabase/functions/plan-renewal-engine/index.ts");
    expect(renewal).not.toContain('.from("profiles")\n          .select("email")');
    expect(renewal).not.toContain('select("full_name, phone, email")');
    expect(renewal).toContain("supabase.auth.admin.getUserById(sub.user_id)");
  });
});
