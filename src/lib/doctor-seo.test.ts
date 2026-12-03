import { describe, expect, it } from "vitest";
import { professionals } from "@/data/professionals";
import { publicPracticeAreas } from "@/lib/practice-areas";
import {
  DOCTOR_PRICE_RANGE, buildDoctorDescription, buildDoctorTitle, buildPhysicianJsonLd, doctorDisplayName, formatCrm,
} from "@/lib/doctor-seo";

const physicians = professionals.filter((p) => p.category === "Médicos Prescritores" && (p.councilLabel ?? "CRM") === "CRM");
const specialty = (p: (typeof physicians)[number]) => publicPracticeAreas(p.tags)[0] || "Clínica Geral e Saúde Integrativa";
const FORBIDDEN = /melhor m[ée]dic|garant|\bcura|resultado/i;

describe("resultado no Google da página de cada médico", () => {
  it("formata o CRM como CRM-UF NNNNN", () => {
    expect(formatCrm("25238/RS")).toBe("CRM-RS 25238");
    expect(formatCrm("235755/SP • 3709/SE")).toBe("CRM-SP 235755");
    expect(formatCrm("3227/RN (Regular) RQE: 5416")).toBe("CRM-RN 3227");
    expect(formatCrm("CRM-PR 49354")).toBe("CRM-PR 49354");
    expect(formatCrm("CUIDADOR-123456")).toBeNull();
    expect(formatCrm("135012-9/RJ")).toBe("CRM-RJ 135012-9");
    expect(formatCrm("190.386/SP")).toBe("CRM-SP 190.386");
    expect(formatCrm("Mt 11370/MT")).toBe("CRM-MT 11370");
    expect(formatCrm("06/142840/SP")).toBe("CRM-SP 142840");
    // Registro boliviano do fundador não vira "CRM-UF" brasileiro.
    expect(formatCrm("10963 - Sta Cruz (BO)")).toBeNull();
  });

  it("mantém Dr./Dra. cadastrados e usa Dr(a). sem adivinhar gênero", () => {
    expect(doctorDisplayName("Dra. Ana Souza")).toBe("Dra. Ana Souza");
    expect(doctorDisplayName("Prof. Dr. Luiz Santos")).toBe("Prof. Dr. Luiz Santos");
    expect(doctorDisplayName("Ana Souza")).toBe("Dr(a). Ana Souza");
  });

  it("todos os médicos: título ≤ 60, descrição ≤ 155, preços oficiais, sem promessas", () => {
    expect(physicians.length).toBeGreaterThan(10);
    for (const p of physicians) {
      const t = buildDoctorTitle(p.name, specialty(p));
      const d = buildDoctorDescription(p.name, p.crm);
      expect(t.length, t).toBeLessThanOrEqual(60);
      expect(d.length, d).toBeLessThanOrEqual(155);
      expect(t).toContain(p.name);
      expect(d).toMatch(/atende por telemedicina na Planta y Raiz/);
      expect(`${t} ${d}`).not.toMatch(FORBIDDEN);
    }
    expect(buildDoctorDescription("Dra. Ana Souza", "12345/SP")).toBe(
      "Dra. Ana Souza (CRM-SP 12345) atende por telemedicina na Planta y Raiz. Consulta por vídeo R$ 150, por chat R$ 100. Agende online.",
    );
  });

  it("JSON-LD Physician com faixa de preço, serviço, Brasil e sameAs só se informado", () => {
    expect(DOCTOR_PRICE_RANGE).toBe("R$ 100–150");
    const base = { name: "Dra. Ana Souza", specialty: "Clínica Geral", crm: "12345/SP", url: "https://plantayraiz.com.br/profissionais/x" };
    const ld = buildPhysicianJsonLd(base) as any;
    expect(ld["@type"]).toBe("Physician");
    expect(ld.priceRange).toBe("R$ 100–150");
    expect(ld.availableService.name).toBe("Consulta online");
    expect(ld.areaServed.name).toBe("BR");
    expect(ld.sameAs).toBeUndefined();
    expect(ld.aggregateRating).toBeUndefined();
    const withIg = buildPhysicianJsonLd({ ...base, instagramUrl: "https://www.instagram.com/dra.ana", websiteUrl: "javascript:alert(1)" }) as any;
    expect(withIg.sameAs).toEqual(["https://www.instagram.com/dra.ana"]);
  });
});
