import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { GoogleAnalyticsProvider } from "@/components/GoogleAnalyticsProvider";
import { analyticsSafeLocation, analyticsSafePath, isAnalyticsRouteChange } from "@/lib/analytics-url";

describe("endereço enviado ao Google Analytics sem dados pessoais", () => {
  it("não repete a visita inicial nem a mesma rota, mas conta uma navegação", () => {
    expect(isAnalyticsRouteChange(null, "/")).toBe(false);
    expect(isAnalyticsRouteChange("/", "/")).toBe(false);
    expect(isAnalyticsRouteChange("/", "/orientacao-tecnica")).toBe(true);
    expect(isAnalyticsRouteChange("/orientacao-tecnica", "/")).toBe(true);
  });

  it("aceitar cookies duas vezes não carrega nem configura novamente o GA4", () => {
    const html = readFileSync("index.html", "utf8");
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    const inserted: { src?: string }[] = [];
    const listeners: Record<string, () => void> = {};
    const window = {
      dataLayer: [] as unknown[],
      addEventListener: (name: string, fn: () => void) => { listeners[name] = fn; },
      requestIdleCallback: (fn: () => void) => fn(),
    };
    const context = {
      window, dataLayer: window.dataLayer, URL, URLSearchParams, Date, console,
      location: { hostname: "plantayraiz.com.br", href: "https://plantayraiz.com.br/?email=private&utm_source=google", origin: "https://plantayraiz.com.br", pathname: "/" },
      document: {
        referrer: "", head: { appendChild: (el: { src?: string }) => inserted.push(el) },
        createElement: () => ({ setAttribute() {}, src: "" }),
        getElementsByTagName: () => [{ parentNode: { insertBefore: (el: { src?: string }) => inserted.push(el) } }],
      },
      localStorage: { getItem: () => null },
      requestIdleCallback: (fn: () => void) => fn(), setTimeout: (fn: () => void) => fn(),
    };
    runInNewContext(scripts.find((s) => s.includes("function gtag()"))!, context);
    runInNewContext(scripts.find((s) => s.includes("function loadAnalytics()"))!, context);
    listeners["plr:cookie-consent"]();
    listeners["plr:cookie-consent"]();
    const commands = window.dataLayer.map((entry) => Array.from(entry as ArrayLike<unknown>));
    expect(commands.filter((args) => args[0] === "config")).toHaveLength(1);
    expect(inserted.filter((el) => el.src?.includes("/gtag/js"))).toHaveLength(0);
    expect(inserted.filter((el) => el.src?.includes("/gtm.js"))).toHaveLength(1);
  });

  it("com histórico automático ativo, o provider não envia visitas nem configura GA4 nas navegações", () => {
    const gtag = vi.fn();
    vi.stubGlobal("window", { gtag });
    try {
      for (const pathname of ["/", "/cadastro", "/orientacao-tecnica", "/telemedicina", "/"]) {
        window.history = { location: { pathname } } as unknown as History;
        expect(GoogleAnalyticsProvider()).toBeNull();
      }
      expect(gtag).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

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
  });
});
