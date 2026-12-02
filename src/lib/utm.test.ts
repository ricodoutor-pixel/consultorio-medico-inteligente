import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildUtmUrl, captureUtmFromLocation, cleanUtmValue, getStoredUtm, READY_LINKS, readUtmFromSearch } from "./utm";

describe("utm (padrão oficial)", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, String(v)),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
    });
  });

  it("normaliza: minúsculas, sem acento, sem espaço", () => {
    expect(cleanUtmValue("Convite Médicos!")).toBe("convite_medicos");
    expect(cleanUtmValue("   ")).toBeUndefined();
    expect(readUtmFromSearch("?utm_source=Instagram&utm_medium=Social&utm_campaign=Convite%20M%C3%A9dicos")).toEqual({
      utm_source: "instagram",
      utm_medium: "social",
      utm_campaign: "convite_medicos",
    });
  });

  it("guarda a origem por 90 dias e só quando há utm_source", () => {
    expect(captureUtmFromLocation({ search: "?utm_medium=x" })).toBeNull();
    captureUtmFromLocation({ search: "?utm_source=teste&utm_medium=teste&utm_campaign=teste" }, 1_000);
    expect(getStoredUtm(2_000)).toEqual({ utm_source: "teste", utm_medium: "teste", utm_campaign: "teste" });
    expect(getStoredUtm(1_000 + 91 * 24 * 3_600_000)).toEqual({});
  });

  it("links prontos seguem o padrão", () => {
    expect(READY_LINKS.instagram_convite_medicos).toBe(
      "https://plantayraiz.com.br/cadastro-profissional?utm_source=instagram&utm_medium=social&utm_campaign=convite_medicos",
    );
    expect(READY_LINKS.whatsapp_robo_brisa).toContain("utm_source=whatsapp&utm_medium=mensagem&utm_campaign=robo_brisa");
    for (const url of Object.values(READY_LINKS)) {
      const q = new URL(url).searchParams;
      for (const k of ["utm_source", "utm_medium", "utm_campaign"]) expect(q.get(k)).toMatch(/^[a-z0-9_-]+$/);
    }
    expect(buildUtmUrl("/", "Brevo", "E-mail", "Campanha Dezembro")).toContain("utm_source=brevo&utm_medium=e-mail&utm_campaign=campanha_dezembro");
  });
});
