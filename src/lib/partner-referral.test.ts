import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => vi.fn());
const update = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc,
    from: () => ({
      update: () => {
        update();
        return {
          eq: () => ({
            is: async () => ({ error: null }),
          }),
        };
      },
    }),
  },
}));

import { persistPartnerReferralOnAccount } from "@/hooks/useReferralTracking";

describe("Wecann partner attribution", () => {
  beforeEach(() => {
    rpc.mockReset();
    update.mockReset();
  });

  it("does not fabricate a partner code", async () => {
    await persistPartnerReferralOnAccount("account-1");
    expect(update).not.toHaveBeenCalled();
  });

  it("persists only through the existing profile and doctor tables", async () => {
    await persistPartnerReferralOnAccount("account-1", "wecann");
    expect(update).toHaveBeenCalledTimes(2);
  });
});
