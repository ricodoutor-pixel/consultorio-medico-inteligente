import { describe, expect, it, vi } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import {
  DISABLED_FUNCTIONS,
  FunctionDisabledError,
  GROUPED_FUNCTIONS,
  installFunctionsRouter,
  resolveFunctionName,
} from "./functions-router";

class FakeFunctionsClient {
  calls: string[] = [];
  invoke(name: string) {
    this.calls.push(name);
    return Promise.resolve({ data: { ok: true }, error: null });
  }
}

function fakeClient() {
  // Como no supabase-js: cada acesso a .functions cria um cliente novo.
  const created: FakeFunctionsClient[] = [];
  const client = {
    get functions() {
      const c = new FakeFunctionsClient();
      created.push(c);
      return c;
    },
  };
  return { client, created };
}

describe("functions-router", () => {
  it("routes grouped exams to exam-analyzer with ?fn=", () => {
    expect(resolveFunctionName("analyze-tremor")).toBe("exam-analyzer?fn=analyze-tremor");
    expect(resolveFunctionName("mp-checkout")).toBe("mp-checkout");
  });

  it("patches every FunctionsClient instance and blocks disabled functions without a request", async () => {
    const { client, created } = fakeClient();
    installFunctionsRouter(client as never);
    installFunctionsRouter(client as never); // idempotente

    const grouped = await client.functions.invoke("analyze-heart-sound");
    expect(grouped).toEqual({ data: { ok: true }, error: null });
    expect(created.at(-1)!.calls).toEqual(["exam-analyzer?fn=analyze-heart-sound"]);

    const normal = client.functions;
    await normal.invoke("mp-checkout");
    expect(normal.calls).toEqual(["mp-checkout"]);

    const off = client.functions;
    const spy = vi.spyOn(FakeFunctionsClient.prototype, "invoke");
    const res = (await off.invoke("maps-timezone")) as { data: unknown; error: unknown };
    expect(res.data).toBeNull();
    expect(res.error).toBeInstanceOf(FunctionDisabledError);
    expect(off.calls).toEqual([]);
    spy.mockRestore();
  });

  it("grouped exams exist in exam-analyzer and are not disabled", () => {
    const src = readFileSync("supabase/functions/exam-analyzer/index.ts", "utf8");
    for (const [name, group] of Object.entries(GROUPED_FUNCTIONS)) {
      expect(group).toBe("exam-analyzer");
      expect(src).toContain(`"${name}"`);
      expect(existsSync(`supabase/functions/${name}/handler.ts`)).toBe(true);
      expect(DISABLED_FUNCTIONS[name]).toBeUndefined();
    }
  });
});
