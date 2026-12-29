import { describe, expect, it, vi } from "vitest";
import { ago, far, locate, travelled, type Step } from "./phone-locate";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
const answer = (reply: object) => rpc.mockReturnValueOnce({ abortSignal: () => Promise.resolve(reply) });

describe("localização do celular", () => {
  it("diz há quanto tempo como se fala", () => {
    expect([0, 59, 60, 119, 120, 3_599, 3_600, 7_200, 172_799, 172_800, 604_800].map(ago)).toEqual([
      "agora", "agora", "há 1 minuto", "há 1 minuto", "há 2 minutos", "há 59 minutos", "há 1 hora", "há 2 horas", "há 47 horas", "há 2 dias", "há 7 dias",
    ]);
  });

  it("diz distâncias em metros e quilômetros", () => {
    expect([12.4, 999, 1_000, 3_240].map(far)).toEqual(["12 m", "999 m", "1 km", "3,2 km"]);
  });

  it("soma o trajeto e não conta o tremor de quem está parado", () => {
    // Um grau de latitude tem uns 111 km.
    const street: Step[] = [[300, -23.55, -46.63], [200, -23.554, -46.63], [100, -23.559, -46.63]];
    expect(travelled(street)).toBeGreaterThan(990);
    expect(travelled(street)).toBeLessThan(1_010);
    const still: Step[] = Array.from({ length: 200 }, (_, i) => [200 - i, -23.55 + (i % 2) * 0.0002, -46.63]);
    expect(travelled(still)).toBe(0);
    expect(travelled([])).toBe(0);
  });

  it("devolve o que o servidor respondeu, ou por que não deu", async () => {
    answer({ data: { phones: [] }, error: null });
    expect(await locate("view")).toEqual({ phones: [] });
    expect(rpc).toHaveBeenLastCalledWith("phone_locate_view", undefined);
    answer({ data: { error: "sign_in_required" }, error: null });
    expect(await locate("view")).toEqual({ error: "sign_in_required" });
    answer({ data: null, error: { code: "PGRST202" } });
    expect(await locate("ring", { p_tracker: "x" })).toEqual({ error: "unavailable" });
    answer({ data: null, error: new TypeError("Failed to fetch") });
    expect(await locate("view")).toEqual({ error: "offline" });
  });
});
