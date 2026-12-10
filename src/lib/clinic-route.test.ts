import { afterEach, describe, expect, it, vi } from "vitest";
import { FALLBACK_CLINICS, normalizeClinics } from "@/data/partner-clinics";
import { distanceKm, formatMinutes, geocodeBrazil, routeByCar } from "@/lib/clinic-route";

afterEach(() => vi.unstubAllGlobals());
const json = (body: unknown) => ({ ok: true, json: async () => body });
const SP = { lat: -23.56, lng: -46.65 };
const BARUERI = { lat: -23.5113, lng: -46.8763 };

describe("rota até a clínica", () => {
  it("usa o trajeto de carro e inverte as coordenadas para o mapa", async () => {
    vi.stubGlobal("fetch", vi.fn(async () =>
      json({ routes: [{ distance: 30828, duration: 1831, geometry: { coordinates: [[-46.65, -23.56], [-46.87, -23.51]] } }] })));
    const r = await routeByCar(SP, BARUERI);
    expect(r.line[0]).toEqual([-23.56, -46.65]);
    expect(r.minutes).toBe(31);
    expect(Math.round(r.km)).toBe(31);
  });

  it("sem serviço de rotas mostra linha reta e não inventa tempo", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("fora do ar"); }));
    const r = await routeByCar(SP, BARUERI);
    expect(r.minutes).toBeNull();
    expect(r.km).toBeCloseTo(distanceKm(SP, BARUERI));
  });

  it("CEP vira rua e cidade antes da busca", async () => {
    const urls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      urls.push(decodeURIComponent(u));
      return u.includes("viacep")
        ? json({ logradouro: "Avenida Paulista", localidade: "São Paulo", uf: "SP" })
        : json([{ lat: "-23.56", lon: "-46.65" }]);
    }));
    expect(await geocodeBrazil("01310-100")).toEqual(SP);
    expect(urls[1]).toContain("Avenida Paulista, São Paulo, SP");
  });

  it("formata horas", () => {
    expect(formatMinutes(59)).toBe("59 min");
    expect(formatMinutes(60)).toBe("1 h");
    expect(formatMinutes(95)).toBe("1 h 35 min");
  });
});

describe("clínicas parceiras", () => {
  it("descarta linha sem coordenada e foto de endereço inseguro", () => {
    const ok = { ...FALLBACK_CLINICS[0], photos: ["https://x.com/a.jpg", "/clinicas/b.webp", "//x.com/c.jpg", "javascript:alert(1)"] };
    const out = normalizeClinics([ok, { ...ok, id: "2", latitude: null }]);
    expect(out).toHaveLength(1);
    expect(out[0].photos).toEqual(["https://x.com/a.jpg", "/clinicas/b.webp"]);
  });

  it("sem CRM, o médico aparece sem título de especialista (CFM)", () => {
    for (const c of FALLBACK_CLINICS) if (!c.doctor_crm) expect(`${c.doctor_name} ${c.doctor_areas}`).not.toMatch(/especialista/i);
  });
});
