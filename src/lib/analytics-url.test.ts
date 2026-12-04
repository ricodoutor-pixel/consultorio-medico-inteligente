import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { analyticsSafeLocation, analyticsSafePath } from "@/lib/analytics-url";

describe("endereço enviado ao Google Analytics sem dados pessoais", () => {
  it("tira e-mail, CPF, token e tudo depois do #", () => {
    expect(analyticsSafePath("/telemedicina", "?email=a@b.com&utm_source=google")).toBe("/telemedicina?utm_source=google");
    expect(analyticsSafePath("/workspace-medico", "?cpf=12345678900")).toBe("/workspace-medico");
    expect(analyticsSafeLocation("https://plantayraiz.com.br/dashboard-paciente#access_token=abc&refresh_token=def")).toBe(
      "https://plantayraiz.com.br/dashboard-paciente",
    );
    expect(analyticsSafeLocation("https://plantayraiz.com.br/orientacao-video?token=xyz&ref=PRZ-1")).toBe(
      "https://plantayraiz.com.br/orientacao-video?ref=PRZ-1",
    );
  });

  it("o GA conta toda visita na entrada, com endereço limpo (index.html)", () => {
    const html = readFileSync("index.html", "utf8");
    expect(html).toMatch(/'analytics_storage': 'granted',/);
    expect(html).toMatch(/<script async src="https:\/\/www\.googletagmanager\.com\/gtag\/js\?id=G-QY3HFCG64L"><\/script>/);
    expect(html).toMatch(/page_location: __pyrSafeLoc,/);
    expect(readFileSync("src/components/GoogleAnalyticsProvider.tsx", "utf8")).toMatch(/page_location: analyticsSafeLocation\(window\.location\.href\)/);
  });
});
