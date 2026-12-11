import { describe, expect, it } from "vitest";
import { FALLBACK_CLINICS } from "@/data/partner-clinics";
import { clinicFallback, clinicLinksFor } from "@/lib/clinic-brisa";
import { speechParts } from "@/lib/brisa-human-voice";

const clinic = FALLBACK_CLINICS[0];

describe("Enfª Brisa na página da clínica", () => {
  it("leva ao agendamento do exame pedido", () => {
    const l = clinicLinksFor("quanto custa o eletrocardiograma?", "O eletrocardiograma custa 75 reais.", clinic);
    expect(l[0].to).toBe(`/presencial/${clinic.slug}?servico=ecg#agendar`);
  });

  it("consulta sem CRM vira reserva, e rota aparece quando perguntam o caminho", () => {
    expect(clinicLinksFor("tem médico de cannabis?", "", clinic)[0].label).toBe("Reservar a consulta");
    expect(clinicLinksFor("como eu chego aí?", "", clinic).some((l) => l.to.endsWith("#chegar"))).toBe(true);
  });

  it("sem a IA, responde o preço ou manda para o 192 na emergência", () => {
    expect(clinicFallback("preço do holter", clinic)).toContain("175 reais");
    expect(clinicFallback("estou com dor no peito", clinic)).toContain("192");
  });

  it("a resposta inteira vira um só áudio, para a voz não trocar no meio", () => {
    expect(speechParts("O eletrocardiograma custa 75 reais. Posso te passar o link ou explicar o exame?")).toEqual(["O eletrocardiograma custa 75 reais. Posso te passar o link ou explicar o exame?"]);
  });
});
