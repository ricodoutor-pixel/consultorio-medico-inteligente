/**
 * Pure utilities for zero-loss migration from Lovable Cloud to independent Supabase.
 * Pure ESM JavaScript (Node + Vitest compatible).
 * Unit-tested via `src/lib/migration-utils.test.ts`.
 */

export const LEGACY_PROJECT_REFS = Object.freeze([
  "shmbwdjuddvquszwkvuq",
  "tkxxoghzhvhjzdoomgss",
]);

// Known drizzle migrations whose exact SQL was already applied under supabase/migrations/
export const DUPLICATED_DRIZZLE_MIGRATIONS = new Set([
  "0000_kyc_payment_proof_kind.sql",
  "0001_kyc_vip_receipt_kind.sql",
  "0052_stop_free_vip_trial_new_doctors.sql",
]);

const PROJECT_REF_RE = /^[a-z0-9]{12,30}$/;

export function assertValidProjectRef(ref) {
  const clean = String(ref || "").trim().toLowerCase();
  if (!PROJECT_REF_RE.test(clean)) {
    throw new Error(`Invalid Supabase project ref: "${ref}" (expected 12-30 lowercase alphanumeric chars)`);
  }
  return clean;
}

/**
 * Rewrites hardcoded legacy Lovable/Supabase project hostnames inside SQL migrations
 * (e.g. pg_cron net.http_post URLs) to the target independent Supabase project ref.
 */
export function rewriteSqlProjectRefs(sql, targetProjectRef) {
  const target = assertValidProjectRef(targetProjectRef);
  let out = sql;
  let replacements = 0;
  for (const legacyRef of LEGACY_PROJECT_REFS) {
    if (legacyRef === target) continue;
    const re = new RegExp(legacyRef, "g");
    const matches = out.match(re);
    if (matches) {
      replacements += matches.length;
      out = out.replace(re, target);
    }
  }
  return { sql: out, replacements };
}

/**
 * Rewrites persisted Storage URLs inside exported DB rows (avatars, attachments, etc.)
 * from legacy Supabase project hosts to the new target Supabase project host.
 */
export function rewriteRowStorageUrls(row, targetProjectRef) {
  const target = assertValidProjectRef(targetProjectRef);
  const changedFields = [];
  const next = { ...row };

  for (const [key, val] of Object.entries(next)) {
    if (typeof val !== "string") continue;
    let updated = val;
    for (const legacyRef of LEGACY_PROJECT_REFS) {
      if (legacyRef === target) continue;
      const legacyHost = `${legacyRef}.supabase.co`;
      if (updated.includes(legacyHost)) {
        updated = updated.split(legacyHost).join(`${target}.supabase.co`);
      }
    }
    if (updated !== val) {
      next[key] = updated;
      changedFields.push(key);
    }
  }

  return { row: next, changedFields };
}

/**
 * Orders combined supabase/migrations and drizzle/migrations deterministically:
 *  1) All timestamped supabase/migrations/*.sql sorted ascending
 *  2) Non-timestamped supabase/migrations/*.sql sorted ascending
 *  3) Non-duplicated drizzle/migrations/*.sql sorted ascending (newest clinical/security patches)
 */
export function buildOrderedMigrationPlan(supabaseFiles, drizzleFiles) {
  const isTimestamped = (f) => /^\d{8,14}_/.test(f);
  const supaTimestamped = supabaseFiles.filter((f) => f.endsWith(".sql") && isTimestamped(f)).sort();
  const supaOther = supabaseFiles.filter((f) => f.endsWith(".sql") && !isTimestamped(f)).sort();
  const drizFiltered = drizzleFiles
    .filter((f) => f.endsWith(".sql") && !DUPLICATED_DRIZZLE_MIGRATIONS.has(f))
    .sort();

  const plan = [];
  let seq = 1;
  for (const filename of [...supaTimestamped, ...supaOther]) {
    plan.push({
      source: "supabase",
      filename,
      orderKey: String(seq++).padStart(4, "0"),
    });
  }
  for (const filename of drizFiltered) {
    plan.push({
      source: "drizzle",
      filename,
      orderKey: String(seq++).padStart(4, "0"),
    });
  }
  return plan;
}
