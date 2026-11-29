import { describe, it, expect } from "vitest";
import {
  assertValidProjectRef,
  rewriteSqlProjectRefs,
  rewriteRowStorageUrls,
  buildOrderedMigrationPlan,
} from "../../scripts/migration/migration-utils.mjs";

describe("Supabase Independence Migration Utilities", () => {
  it("validates Supabase project refs strictly", () => {
    expect(assertValidProjectRef("nyyrafxbqjagkmqaledp")).toBe("nyyrafxbqjagkmqaledp");
    expect(() => assertValidProjectRef("bad ref; drop table")).toThrow();
    expect(() => assertValidProjectRef("short")).toThrow();
  });

  it("rewrites hardcoded legacy project refs inside SQL pg_cron triggers", () => {
    const sql = `
      SELECT net.http_post(
        url := 'https://shmbwdjuddvquszwkvuq.supabase.co/functions/v1/consultation-offer',
        headers := '{"Content-Type":"application/json"}'::jsonb
      );
      -- legacy ref tkxxoghzhvhjzdoomgss
    `;
    const res = rewriteSqlProjectRefs(sql, "saopaulonewproject01");
    expect(res.replacements).toBe(2);
    expect(res.sql).toContain("https://saopaulonewproject01.supabase.co/functions/v1/consultation-offer");
    expect(res.sql).not.toContain("shmbwdjuddvquszwkvuq");
    expect(res.sql).not.toContain("tkxxoghzhvhjzdoomgss");
  });

  it("rewrites persisted Storage avatar URLs inside exported DB rows without altering non-matching fields", () => {
    const row = {
      id: "user-1",
      full_name: "Dra. Suelen",
      avatar_url: "https://shmbwdjuddvquszwkvuq.supabase.co/storage/v1/object/public/avatars/doctors/suelen.jpg",
      local_avatar: "/avatars/dra-suelen.jpg",
      rating: 5,
    };
    const res = rewriteRowStorageUrls(row, "saopaulonewproject01");
    expect(res.changedFields).toEqual(["avatar_url"]);
    expect(res.row.avatar_url).toBe(
      "https://saopaulonewproject01.supabase.co/storage/v1/object/public/avatars/doctors/suelen.jpg",
    );
    expect(res.row.local_avatar).toBe("/avatars/dra-suelen.jpg");
    expect(res.row.rating).toBe(5);
  });

  it("orders supabase/migrations before drizzle/migrations and excludes exact duplicated drizzle files", () => {
    const plan = buildOrderedMigrationPlan(
      ["create_diretoria_ia_relatorios.sql", "20260301050316_init.sql", "20261115040000_fix.sql"],
      [
        "0000_kyc_payment_proof_kind.sql",
        "0001_kyc_vip_receipt_kind.sql",
        "0002_vendor_categories.sql",
        "0052_stop_free_vip_trial_new_doctors.sql",
        "0066_server_only_orders_and_safe_vendor_insert.sql",
      ],
    );
    expect(plan.map((p) => `${p.source}:${p.filename}`)).toEqual([
      "supabase:20260301050316_init.sql",
      "supabase:20261115040000_fix.sql",
      "supabase:create_diretoria_ia_relatorios.sql",
      "drizzle:0002_vendor_categories.sql",
      "drizzle:0066_server_only_orders_and_safe_vendor_insert.sql",
    ]);
  });
});
