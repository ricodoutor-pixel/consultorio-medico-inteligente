#!/usr/bin/env node
/**
 * Deploys the curated core Edge Functions manifest to the independent Supabase project.
 * Never prints secret values — only checks secret presence by name.
 *
 * Usage:
 *   SUPABASE_ACCESS_TOKEN=<pat> node scripts/migration/deploy-core-functions.mjs \
 *     --project-ref <TARGET_REF> [--tier tier1|all] [--dry-run]
 */

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { assertValidProjectRef } from "./migration-utils.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..");

function parseArgs(argv) {
  const args = { tier: "tier1", dryRun: false, supabaseBin: "supabase" };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === "--project-ref" && argv[i + 1]) args.projectRef = argv[++i];
    else if (argv[i] === "--tier" && argv[i + 1]) args.tier = argv[++i];
    else if (argv[i] === "--dry-run") args.dryRun = true;
    else if (argv[i] === "--bin" && argv[i + 1]) args.supabaseBin = argv[++i];
  }
  return args;
}

function checkRemoteSecrets(supabaseBin, projectRef, requiredSecrets) {
  try {
    const out = execFileSync(supabaseBin, ["secrets", "list", "--project-ref", projectRef], {
      cwd: REPO_ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    const presentNames = new Set(
      out
        .split(/\r?\n/)
        .map((line) => line.trim().split(/\s+|\|/)[0]?.trim())
        .filter(Boolean),
    );
    const missing = requiredSecrets.filter((name) => !presentNames.has(name));
    return { checked: true, missing, present_count: requiredSecrets.length - missing.length };
  } catch (err) {
    return { checked: false, error: String(err.message || err).slice(0, 200), missing: [] };
  }
}

function main() {
  const args = parseArgs(process.argv);
  if (!args.projectRef) {
    console.error(
      "Usage: SUPABASE_ACCESS_TOKEN=<pat> node scripts/migration/deploy-core-functions.mjs --project-ref <REF> [--tier tier1|all] [--dry-run]",
    );
    process.exit(1);
  }
  const projectRef = assertValidProjectRef(args.projectRef);
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, "core-functions.json"), "utf8"));

  const list =
    args.tier === "all"
      ? [...manifest.tier1_essential, ...manifest.tier2_extended]
      : [...manifest.tier1_essential];

  console.log(`[deploy] Target ref: ${projectRef} | Tier: ${args.tier} | Functions: ${list.length}`);

  if (!args.dryRun) {
    const secretAudit = checkRemoteSecrets(args.supabaseBin, projectRef, manifest.required_secrets);
    console.log("[deploy] Required secrets audit (names only):", JSON.stringify(secretAudit));
    if (secretAudit.checked && secretAudit.missing.length > 0) {
      console.warn("[deploy][WARN] Missing required secrets on target:", secretAudit.missing.join(", "));
    }
  }

  const succeeded = [];
  const failed = [];

  for (const fn of list) {
    const fnDir = path.join(REPO_ROOT, "supabase", "functions", fn.name, "index.ts");
    if (!fs.existsSync(fnDir)) {
      failed.push({ name: fn.name, error: "index.ts missing" });
      continue;
    }

    const cliArgs = ["functions", "deploy", fn.name, "--project-ref", projectRef];
    if (fn.verify_jwt === false) cliArgs.push("--no-verify-jwt");

    if (args.dryRun) {
      console.log(`[dry-run] ${args.supabaseBin} ${cliArgs.join(" ")}`);
      succeeded.push(fn.name);
      continue;
    }

    try {
      execFileSync(args.supabaseBin, cliArgs, {
        cwd: REPO_ROOT,
        stdio: ["ignore", "pipe", "pipe"],
      });
      succeeded.push(fn.name);
      console.log(`[deploy][OK] ${fn.name}`);
    } catch (err) {
      const stderr = err?.stderr ? String(err.stderr).slice(0, 300) : String(err.message || err);
      failed.push({ name: fn.name, error: stderr });
      console.error(`[deploy][FAIL] ${fn.name}: ${stderr}`);
    }
  }

  console.log("\n=== DEPLOY SUMMARY ===");
  console.log(JSON.stringify({ projectRef, tier: args.tier, total: list.length, ok: succeeded.length, failed }, null, 2));
  if (failed.length > 0) process.exit(2);
}

main();
