import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { slugify } from "@/lib/clinic-route";

const sql = readFileSync("supabase/migrations/20261212100000_presencial_expansao.sql", "utf8");
const bodies = [...sql.matchAll(/\$contrato\$([\s\S]*?)\$contrato\$/g)].map((m) => m[1]);
const screens = ["src/components/presencial/ClinicPartnerDialog.tsx", "src/pages/MedicoPresencial.tsx"].map((f) => readFileSync(f, "utf8"));

describe("contratos da rede presencial", () => {
  it("há um contrato de médico e um de clínica, com a divisão 60/20/20", () => {
    expect(bodies).toHaveLength(2);
    for (const b of bodies) {
      expect(b).toContain("PLANTA Y RAÍZ LTDA, CNPJ 30.740.319/0001-14");
      expect(b).toContain("{{PARTE}}");
      expect(b).toMatch(/60% para o.*20% para a clínica.*20% para a PLATAFORMA/i);
      expect(b).toContain("não constituem pagamento por indicação ou encaminhamento");
      expect(b).toContain("agenda mínima");
    }
  });

  it("o contrato vigente usa a razão social do CNPJ e guarda os anteriores", () => {
    const v3 = readFileSync("supabase/migrations/20261212120000_presencial_ajustes_cfm.sql", "utf8");
    expect(v3).toContain("30.740.319 EDILSON BEZERRA DA SILVA, nome fantasia PLANTA Y RAIZ");
    expect(v3).not.toMatch(/delete from|truncate|drop table/i);
  });

  it("quem apenas solicita exame não recebe, nas duas telas", () => {
    for (const s of screens) expect(s).toMatch(/Quem apenas solicita/);
  });

  it("as telas não prometem renda nem citam a divisão antiga", () => {
    for (const s of screens) {
      expect(s).toContain("60% médico, 20% clínica e 20% Planta y Raíz");
      expect(s).not.toMatch(/70%|garantid|renda/i);
    }
  });

  it("o mapa público exige aprovação do administrador", () => {
    expect(sql).toContain("using (status = 'active' and kyc_status = 'approved')");
    expect(sql).toContain("check (status <> 'active' or kyc_status = 'approved')");
  });

  it("o nome da clínica vira endereço de página", () => expect(slugify("Clínica São José Campinas")).toBe("clinica-sao-jose-campinas"));
});
