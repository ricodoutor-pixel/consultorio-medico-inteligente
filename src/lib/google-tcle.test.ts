import { beforeEach, describe, expect, it, vi } from "vitest";
import { forgetGoogleTcle, readGoogleTcle, rememberGoogleTcle } from "@/lib/google-tcle";

// Armazenamento do navegador simulado (o projeto não usa jsdom nos testes).
const store = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, String(v)),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
});

describe("aceite do TCLE guardado para o login com Google", () => {
  beforeEach(() => store.clear());
  it("guarda a hora do aceite e apaga ao desmarcar", () => {
    expect(readGoogleTcle()).toBeNull();
    rememberGoogleTcle("BR");
    const t = readGoogleTcle()!;
    expect(t.version).toBe("2026.1");
    expect(Date.now() - Date.parse(t.accepted_at)).toBeLessThan(5000);
    expect((t.checks as Record<string, unknown>).via).toBe("google");
    forgetGoogleTcle();
    expect(readGoogleTcle()).toBeNull();
  });

  it("ignora aceite corrompido", () => {
    localStorage.setItem("pr_pending_tcle", "{quebrado");
    expect(readGoogleTcle()).toBeNull();
  });
});
