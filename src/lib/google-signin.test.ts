import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GOOGLE_CLIENT_ID, isFreshAccount, makeNonce, useSiteGoogleFromQuery } from "@/lib/google-signin";

describe("login com Google no próprio site", () => {
  it("só trata como conta nova quem foi criado há menos de 30 min", () => {
    const now = Date.parse("2026-12-03T12:00:00Z");
    expect(isFreshAccount("2026-12-03T11:50:00Z", now)).toBe(true);
    expect(isFreshAccount("2026-12-03T11:00:00Z", now)).toBe(false);
    expect(isFreshAccount(undefined, now)).toBe(false);
  });

  it("botão novo só com ?google=site enquanto não passar no teste", () => {
    expect(useSiteGoogleFromQuery(new URLSearchParams("google=site"))).toBe(true);
    expect(useSiteGoogleFromQuery(new URLSearchParams(""))).toBe(false);
  });

  it("nonce: o Google recebe o SHA-256 do valor enviado ao Supabase", async () => {
    const n = await makeNonce();
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(n.raw));
    const hex = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
    expect(n.hashed).toBe(hex);
    expect(GOOGLE_CLIENT_ID).toMatch(/^577454444079-.*\.apps\.googleusercontent\.com$/);
  });

  it("/auth/callback não regrava o papel de conta antiga e nenhuma tela usa o login do Lovable", () => {
    const cb = readFileSync("src/pages/AuthCallback.tsx", "utf8");
    expect(cb).toMatch(/isFreshAccount\(session\.user\.created_at\)/);
    const cad = readFileSync("src/pages/Cadastro.tsx", "utf8");
    expect(cad).toContain("redirectTo: `${window.location.origin}/auth/callback`");
    expect(cad).not.toMatch(/integrations\/lovable|~oauth/);
  });
});

describe("TCLE antes do Google (03/12/2026)", () => {
  it("o botão do Google só funciona com a caixa do TCLE marcada", () => {
    const cad = readFileSync("src/pages/Cadastro.tsx", "utf8");
    expect(cad).toContain("disabled={!tcleAccepted}");
    expect(cad).toMatch(/!tcleAccepted \? \(\s*<p[^>]*>Marque a caixa do TCLE/);
    expect(cad).toMatch(/if \(v\) rememberGoogleTcle\(country\); else forgetGoogleTcle\(\);/);
  });

  it("conta nova pelo Google grava o TCLE com a hora do aceite", () => {
    const cb = readFileSync("src/pages/AuthCallback.tsx", "utf8");
    expect(cb).toMatch(/readGoogleTcle\(\)/);
    expect(cb).toMatch(/runPendingSignup\(session\.user\.id, \{ v: 1, \.\.\.\(tcle \? \{ tcle \} : \{\}\) \}\)/);
  });
});
