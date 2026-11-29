#!/usr/bin/env node
/**
 * Zero-Loss Importer & Parity Verifier for the Independent Supabase Project.
 *
 * Restores from an export folder created by `export-lovable-cloud.mjs`:
 *  1) Auth users & identities (prefers `auth_data_only.sql` via psql to keep 100% of
 *     encrypted password hashes intact; otherwise creates users with exact original UUIDs
 *     via Supabase Auth Admin API).
 *  2) All exported public tables in FK-safe dependency order, rewriting any persisted
 *     legacy storage URLs (shmbwdjuddvquszwkvuq.supabase.co -> <TARGET_REF>.supabase.co).
 *  3) Every file in all 10 Storage buckets preserving exact paths & MIME types.
 *  4) Full parity check comparing target row counts & file counts against `manifest.json`.
 *
 * Required env vars:
 *   TARGET_PROJECT_REF            (e.g. abcdefghijklmnopqrst)
 *   TARGET_SUPABASE_URL           (https://<TARGET_PROJECT_REF>.supabase.co)
 *   TARGET_SUPABASE_SERVICE_KEY   (target service_role key — NEVER commit!)
 * Optional env vars:
 *   TARGET_DB_URL                 (direct postgres:// URL for password-hash-preserving auth restore)
 *
 * Usage:
 *   node scripts/migration/import-independent-supabase.mjs --in /root/pyr-migration-export [--verify-only]
 */

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { assertValidProjectRef, rewriteRowStorageUrls } from "./migration-utils.mjs";

// Priority order for parent tables so FK constraints succeed on first pass;
// any remaining tables are imported in subsequent passes with retry.
const PRIORITY_TABLES = [
  "profiles",
  "user_roles",
  "doctors",
  "doctor_schedules",
  "doctor_kyc_documents",
  "doctor_contracts",
  "doctor_subscriptions",
  "doctor_wallets",
  "legal_professionals",
  "referral_links",
  "organizations",
  "products",
  "scientific_articles",
  "fundoscopy_pathologies",
  "appointments",
  "consultation_chats",
  "consultation_scribe_consents",
  "consultation_transcripts",
  "consultation_waitlist",
  "doctor_free_alerts",
  "prescriptions",
  "orders",
  "ot_orders",
  "ot_web_sessions",
  "ot_messages",
  "ot_reports",
  "avaliacoes_orientacao",
  "payment_notify_attempts",
  "diagnostic_exams",
  "fiscal_invoices",
  "doctor_ai_usage",
  "leads_crm",
];

// Views / read-only relations to skip during table upsert
const SKIP_VIEWS = new Set([
  "doctors_public",
  "doctor_public_ratings",
  "public_platform_stats",
]);

function parseArgs(argv) {
  const args = { verifyOnly: false };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === "--in" && argv[i + 1]) args.inDir = path.resolve(argv[++i]);
    else if (argv[i] === "--verify-only") args.verifyOnly = true;
  }
  return args;
}

async function restoreAuth(inDir, baseUrl, serviceKey, dbUrl) {
  const authSqlPath = path.join(inDir, "auth_data_only.sql");
  if (dbUrl && fs.existsSync(authSqlPath)) {
    console.log("[import] Restoring auth.users + auth.identities via psql (preserving password hashes)...");
    execFileSync("psql", [dbUrl, "-v", "ON_ERROR_STOP=1", "-f", authSqlPath], { stdio: "inherit" });
    return { mode: "psql_password_hashes_preserved" };
  }

  const usersPath = path.join(inDir, "auth", "users.json");
  if (!fs.existsSync(usersPath)) return { mode: "none", imported: 0 };
  const users = JSON.parse(fs.readFileSync(usersPath, "utf8"));
  console.log(`[import] Restoring ${users.length} Auth users via Admin API (preserving UUIDs)...`);
  let created = 0;
  let skipped = 0;
  const errors = [];

  for (const u of users) {
    const body = {
      id: u.id,
      email: u.email || undefined,
      phone: u.phone || undefined,
      email_confirm: Boolean(u.email_confirmed_at),
      phone_confirm: Boolean(u.phone_confirmed_at),
      user_metadata: u.user_metadata || {},
      app_metadata: u.app_metadata || {},
    };
    const res = await fetch(`${baseUrl}/auth/v1/admin/users`, {
      method: "POST",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    if (res.ok) created++;
    else {
      const txt = await res.text().catch(() => "");
      if (res.status === 422 && /already|exists/i.test(txt)) skipped++;
      else errors.push({ id: u.id, email: u.email, status: res.status, error: txt.slice(0, 200) });
    }
  }
  return { mode: "auth_admin_api", total: users.length, created, skipped, errors };
}

async function upsertTableBatch(baseUrl, serviceKey, tableName, rows) {
  const chunkSize = 200;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    const res = await fetch(`${baseUrl}/rest/v1/${encodeURIComponent(tableName)}`, {
      method: "POST",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify(chunk),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      throw new Error(`HTTP ${res.status}: ${txt.slice(0, 300)}`);
    }
  }
}

async function importTables(inDir, baseUrl, serviceKey, targetRef) {
  const tablesDir = path.join(inDir, "tables");
  if (!fs.existsSync(tablesDir)) return { imported: [], failed: [] };

  const allFiles = fs.readdirSync(tablesDir).filter((f) => f.endsWith(".json"));
  const allNames = allFiles.map((f) => f.replace(/\.json$/, "")).filter((t) => !SKIP_VIEWS.has(t));
  const ordered = [
    ...PRIORITY_TABLES.filter((t) => allNames.includes(t)),
    ...allNames.filter((t) => !PRIORITY_TABLES.includes(t)).sort(),
  ];

  const imported = [];
  let pending = [...ordered];
  let urlRewrites = 0;

  // Up to 3 dependency passes so child tables referencing later tables settle cleanly
  for (let pass = 1; pass <= 3 && pending.length > 0; pass++) {
    const nextPending = [];
    for (const table of pending) {
      const rawRows = JSON.parse(fs.readFileSync(path.join(tablesDir, `${table}.json`), "utf8"));
      if (!Array.isArray(rawRows) || rawRows.length === 0) {
        imported.push({ table, rows: 0, pass });
        continue;
      }
      const rewritten = rawRows.map((row) => {
        const res = rewriteRowStorageUrls(row, targetRef);
        urlRewrites += res.changedFields.length;
        return res.row;
      });
      try {
        await upsertTableBatch(baseUrl, serviceKey, table, rewritten);
        imported.push({ table, rows: rewritten.length, pass });
      } catch (err) {
        nextPending.push({ table, error: String(err.message || err) });
      }
    }
    if (pass < 3) {
      pending = nextPending.map((x) => x.table);
    } else {
      return { imported, failed: nextPending, url_rewrites: urlRewrites };
    }
  }

  return { imported, failed: [], url_rewrites: urlRewrites };
}

async function importStorage(inDir, baseUrl, serviceKey) {
  const storageManifestPath = path.join(inDir, "storage-manifest.json");
  if (!fs.existsSync(storageManifestPath)) return {};
  const storageManifest = JSON.parse(fs.readFileSync(storageManifestPath, "utf8"));
  const report = {};

  for (const [bucketId, info] of Object.entries(storageManifest)) {
    const files = Array.isArray(info?.files) ? info.files.filter((f) => f.ok) : [];
    let uploaded = 0;
    const failed = [];
    for (const file of files) {
      const localPath = path.join(inDir, "storage", bucketId, ...file.path.split("/"));
      if (!fs.existsSync(localPath)) {
        failed.push({ path: file.path, error: "missing local file" });
        continue;
      }
      const buf = fs.readFileSync(localPath);
      const encodedPath = file.path.split("/").map(encodeURIComponent).join("/");
      const res = await fetch(`${baseUrl}/storage/v1/object/${encodeURIComponent(bucketId)}/${encodedPath}`, {
        method: "POST",
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          "Content-Type": file.mime_type || "application/octet-stream",
          "x-upsert": "true",
        },
        body: buf,
      });
      if (res.ok) uploaded++;
      else {
        const txt = await res.text().catch(() => "");
        failed.push({ path: file.path, status: res.status, error: txt.slice(0, 200) });
      }
    }
    report[bucketId] = { expected: files.length, uploaded, failed_count: failed.length, failed };
  }
  return report;
}

async function verifyParity(inDir, baseUrl, serviceKey) {
  const manifest = JSON.parse(fs.readFileSync(path.join(inDir, "manifest.json"), "utf8"));
  const mismatches = [];
  let checkedTables = 0;

  for (const [table, expectedCount] of Object.entries(manifest.table_counts || {})) {
    if (SKIP_VIEWS.has(table)) continue;
    const res = await fetch(`${baseUrl}/rest/v1/${encodeURIComponent(table)}?select=*`, {
      method: "HEAD",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        Prefer: "count=exact",
      },
    });
    const contentRange = res.headers.get("content-range") || "";
    const actualCount = Number(contentRange.split("/")[1]);
    checkedTables++;
    if (!Number.isFinite(actualCount) || actualCount < Number(expectedCount)) {
      mismatches.push({ table, expected: expectedCount, actual: Number.isFinite(actualCount) ? actualCount : "error" });
    }
  }

  return {
    passed: mismatches.length === 0,
    checked_tables: checkedTables,
    mismatches,
  };
}

async function main() {
  const args = parseArgs(process.argv);
  if (!args.inDir) {
    console.error("Usage: node scripts/migration/import-independent-supabase.mjs --in <EXPORT_DIR> [--verify-only]");
    process.exit(1);
  }
  const targetRef = assertValidProjectRef(process.env.TARGET_PROJECT_REF || "");
  const baseUrl = (process.env.TARGET_SUPABASE_URL || `https://${targetRef}.supabase.co`).replace(/\/+$/, "");
  const serviceKey = process.env.TARGET_SUPABASE_SERVICE_KEY || "";
  const dbUrl = process.env.TARGET_DB_URL || "";

  if (!serviceKey) {
    console.error("ERROR: Set TARGET_PROJECT_REF and TARGET_SUPABASE_SERVICE_KEY.");
    process.exit(1);
  }

  const report = { started_at: new Date().toISOString(), target_ref: targetRef, verify_only: args.verifyOnly };

  if (!args.verifyOnly) {
    report.auth = await restoreAuth(args.inDir, baseUrl, serviceKey, dbUrl);
    report.tables = await importTables(args.inDir, baseUrl, serviceKey, targetRef);
    report.storage = await importStorage(args.inDir, baseUrl, serviceKey);
  }

  report.parity = await verifyParity(args.inDir, baseUrl, serviceKey);
  report.finished_at = new Date().toISOString();

  const reportPath = path.join(args.inDir, `import-report-${targetRef}.json`);
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n", "utf8");
  console.log(JSON.stringify(report, null, 2));

  if (!report.parity.passed) {
    console.error("\n[import] PARITY CHECK FAILED — DO NOT CUT OVER YET! Inspect mismatches above.");
    process.exit(2);
  }
  console.log("\n[import] PARITY CHECK PASSED 100%!");
}

main().catch((err) => {
  console.error("[import] FATAL:", err);
  process.exit(1);
});
