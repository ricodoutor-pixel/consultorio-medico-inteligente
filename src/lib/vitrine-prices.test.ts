import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SERVICES } from "@/lib/pricing";

// Dr. Edilson, 03/12/2026: vitrine e Google mostram o valor cobrado de fato (vídeo R$ 150, chat R$ 100).
// O valor próprio do médico só aparece na Consulta Premium, que é a única que o servidor cobra por médico.
describe("preço exibido = preço cobrado", () => {
  it("tabela oficial: vídeo R$ 150 e chat R$ 100", () => {
    expect(SERVICES.consulta_video.price).toBe(150);
    expect(SERVICES.consulta_chat.price).toBe(100);
  });

  it("a vitrine não usa o valor do cadastro como preço de consulta", () => {
    const hook = readFileSync("src/hooks/useRealProfessionals.ts", "utf8");
    expect(hook).not.toMatch(/const priceValue = Number\([^)]*price_video_chat/);
    expect(hook).toMatch(/const priceValue = OFFICIAL_VIDEO_PRICE;/);
  });

  it("Premium usa a mesma faixa do servidor (R$ 100 a R$ 2.000, senão R$ 180)", () => {
    const server = readFileSync("supabase/functions/_shared/consultation-price.ts", "utf8");
    expect(server).toMatch(/custom >= 100 && custom <= 2000/);
    for (const f of ["src/pages/Agendamento.tsx", "src/components/doctor/DoctorServiceMenu.tsx", "src/pages/Profissionais.tsx"]) {
      expect(readFileSync(f, "utf8"), f).toMatch(/>= 100 && [a-zA-Z]+ <= 2000/);
    }
  });
});
