import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { createMirrorToken, isValidMirrorToken, mirrorChannelName, mirrorPhoneUrl, mirrorTokenFromHash, shouldAcceptOffer } from "@/lib/phone-mirror";

describe("pareamento do celular por QR", () => {
  it("gera um código de 128 bits diferente a cada QR", () => {
    const a = createMirrorToken();
    const b = createMirrorToken();
    expect(a).toMatch(/^[a-f0-9]{32}$/);
    expect(a).not.toBe(b);
  });

  it("leva o código só no # do endereço, fora de servidores e do Analytics", () => {
    const token = "0123456789abcdef0123456789abcdef";
    const url = new URL(mirrorPhoneUrl("https://exemplo.test", token));
    expect(url.search).toBe("");
    expect(url.pathname).toBe("/espelhamento/celular");
    expect(mirrorTokenFromHash(url.hash)).toBe(token);
  });

  it("recusa endereço sem código ou com código malformado", () => {
    expect(mirrorTokenFromHash("")).toBeNull();
    expect(mirrorTokenFromHash("#s=abc")).toBeNull();
    expect(mirrorTokenFromHash("#s=0123456789abcdef0123456789abcdeZ")).toBeNull();
    expect(isValidMirrorToken(undefined)).toBe(false);
  });

  it("aceita um único celular por QR e ignora qualquer outro depois", () => {
    const first = createMirrorToken();
    const second = createMirrorToken();
    expect(shouldAcceptOffer(null, first)).toBe(true);
    expect(shouldAcceptOffer(first, second)).toBe(false);
    expect(shouldAcceptOffer(first, first)).toBe(false);
    expect(shouldAcceptOffer(null, "")).toBe(false);
    expect(shouldAcceptOffer(null, { peer: first })).toBe(false);
  });

  it("usa um canal próprio por código", () => {
    const token = createMirrorToken();
    expect(mirrorChannelName(token)).toBe(`public:mirror:${token}`);
  });
});
