import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addToLog, clearLog, MAX_ENTRIES, readLog } from "@/lib/mirror-log";

describe("registro das confirmações", () => {
  let stored: Map<string, string>;
  beforeEach(() => {
    stored = new Map();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => void stored.set(key, value),
      removeItem: (key: string) => void stored.delete(key),
    });
    vi.useFakeTimers({ now: 1_000 });
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("guarda a hora, o aplicativo e a decisão, sem a mensagem nem o contato", () => {
    const question = { app: "WhatsApp Business", kind: "send", label: "Enviar", title: "Maria", chat: true, text: "Olá", more: false, sure: "bilhete" } as const;
    addToLog("a", { ...question, result: "done" });
    vi.setSystemTime(2_000);
    addToLog("a", { ...question, result: "cancelled" });
    expect(readLog("a")).toEqual([
      { at: 2_000, app: "WhatsApp Business", kind: "send", result: "cancelled" },
      { at: 1_000, app: "WhatsApp Business", kind: "send", result: "done" },
    ]);
    expect([...stored.values()].join()).not.toMatch(/Maria|Olá|bilhete/);
  });

  it("cada conta tem o seu, com limite, e a pessoa pode apagá-lo", () => {
    for (let i = 0; i < MAX_ENTRIES + 5; i++) addToLog("a", { app: `app ${i}`, kind: "call", result: "failed" });
    expect(readLog("a")).toHaveLength(MAX_ENTRIES);
    expect(readLog("a")[0].app).toBe(`app ${MAX_ENTRIES + 4}`);
    expect(readLog("b")).toEqual([]);
    addToLog("b", { app: "outro", kind: "change", result: "done" });
    expect(clearLog("a")).toEqual([]);
    expect([readLog("a").length, readLog("b").length]).toEqual([0, 1]);
  });

  it("registro estragado ou armazenamento bloqueado não derruba a página", () => {
    localStorage.setItem("espelho:registro:a", "{");
    expect(readLog("a")).toEqual([]);
    const blocked = () => { throw new Error("bloqueado"); };
    vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked, removeItem: blocked });
    expect(readLog("a")).toEqual([]);
    expect(addToLog("a", { app: "app", kind: "send", result: "done" })).toHaveLength(1);
    expect(clearLog("a")).toEqual([]);
  });
});
