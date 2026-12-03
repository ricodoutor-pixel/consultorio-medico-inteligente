import { beforeEach, describe, expect, it, vi } from "vitest";

const { calls, existing, updateUser, linkReferral } = vi.hoisted(() => ({
  calls: [] as { table: string; op: string; payload?: unknown }[],
  existing: {} as Record<string, unknown[]>,
  updateUser: vi.fn(async (_arg: unknown) => ({ data: {}, error: null })),
  linkReferral: vi.fn(async (_id: string, _ref?: string) => undefined),
}));

function table(name: string) {
  const chain: any = {
    select: () => chain,
    eq: () => chain,
    limit: async () => ({ data: existing[name] ?? [], error: null }),
    insert: async (payload: unknown) => {
      calls.push({ table: name, op: "insert", payload });
      return { error: null };
    },
    update: (payload: unknown) => {
      calls.push({ table: name, op: "update", payload });
      return { eq: async () => ({ error: null }) };
    },
  };
  return chain;
}

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: (name: string) => table(name), auth: { updateUser } },
}));
vi.mock("@/hooks/useReferralTracking", () => ({ linkReferralOnSignup: linkReferral }));

import { finishPendingSignup, runPendingSignup, type PendingSignup } from "@/lib/pending-signup";

const pending: PendingSignup = {
  v: 1,
  tcle: { version: "2026.1", accepted_at: "2026-12-03T12:00:00.000Z", checks: { read: true }, user_agent: "test" },
  ref: "PRZ-ABC123",
  profile: { full_name: "Teste" },
  vendor: { store_name: "Loja", kyc_status: "pending", is_kyc_approved: false },
};

describe("cadastro concluído sem sessão (confirmação de e-mail)", () => {
  beforeEach(() => {
    calls.length = 0;
    for (const k of Object.keys(existing)) delete existing[k];
    updateUser.mockClear();
    linkReferral.mockClear();
  });

  it("grava perfil, loja, TCLE (data do aceite original) e indicação com o código guardado", async () => {
    await runPendingSignup("u1", pending);
    expect(calls.map((c) => `${c.table}:${c.op}`)).toEqual(["profiles:update", "vendors:insert", "tcle_consents:insert"]);
    const tcle = calls.find((c) => c.table === "tcle_consents")!.payload as Record<string, unknown>;
    expect(tcle.user_id).toBe("u1");
    expect(tcle.accepted_at).toBe("2026-12-03T12:00:00.000Z");
    expect(String(tcle.hash)).toMatch(/^[0-9a-f]{64}$/);
    expect(linkReferral).toHaveBeenCalledWith("u1", "PRZ-ABC123");
  });

  it("não duplica loja nem TCLE já gravados", async () => {
    existing.vendors = [{ id: "v" }];
    existing.tcle_consents = [{ id: "t" }];
    await runPendingSignup("u1", pending);
    expect(calls.filter((c) => c.op === "insert")).toEqual([]);
  });

  it("no primeiro login conclui uma vez e limpa a pendência", async () => {
    await finishPendingSignup({ id: "u2", user_metadata: { pending_signup: pending } } as any);
    expect(updateUser).toHaveBeenCalledWith({ data: { pending_signup: null } });
    calls.length = 0;
    await finishPendingSignup({ id: "u2", user_metadata: { pending_signup: null } } as any);
    expect(calls).toEqual([]);
  });
});
