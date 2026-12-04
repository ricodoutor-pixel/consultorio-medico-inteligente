import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Cabeçalhos de segurança (03/12/2026). CSP em "só relatar" por 1 semana antes de valer.
const h = readFileSync("public/.htaccess", "utf8").replace(/\r\n/g, "\n");

describe("cabeçalhos de segurança", () => {
  it("HSTS, nosniff e Referrer-Policy", () => {
    expect(h).toContain('Header always set Strict-Transport-Security "max-age=31536000"');
    expect(h).toContain('Header set X-Content-Type-Options "nosniff"');
    expect(h).toContain('Header set Referrer-Policy "strict-origin-when-cross-origin"');
  });

  it("Permissions-Policy: câmera e microfone só para o site e o Jitsi; o resto bloqueado", () => {
    const pp = h.match(/Header set Permissions-Policy '(.+)'/)?.[1] ?? "";
    // Aspas simples por fora: o servidor (LiteSpeed) não tira "\" do valor; as aspas duplas vão literais.
    expect(pp).toContain('camera=(self "https://meet.plantayraiz.com.br"');
    expect(pp).toContain('microphone=(self "https://meet.plantayraiz.com.br"');
    expect(pp).not.toContain("\\");
    for (const off of ["usb=()", "serial=()", "bluetooth=()", "interest-cohort=()"]) expect(pp).toContain(off);
  });

  it("CSP só relata (não bloqueia) e cobre os serviços usados", () => {
    expect(h).not.toMatch(/Header set Content-Security-Policy "/);
    const csp = h.match(/Header set Content-Security-Policy-Report-Only "(.+)"/)?.[1] ?? "";
    for (const host of ["*.supabase.co", "www.googletagmanager.com", "connect.facebook.net", "analytics.tiktok.com", "sdk.mercadopago.com", "meet.plantayraiz.com.br", "accounts.google.com"]) {
      expect(csp, host).toContain(host);
    }
    expect(csp).toContain("object-src 'none'");
  });
});
