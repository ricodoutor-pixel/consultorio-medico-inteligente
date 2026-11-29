#!/usr/bin/env node
/**
 * Zero-Loss Exporter for Lovable Cloud (shmbwdjuddvquszwkvuq) -> Local/VPS Backup Dir.
 *
 * Exports:
 *  1) Optional full PostgreSQL dump via pg_dump (if SOURCE_DB_URL is provided) —
 *     preserves auth.users password hashes, auth.identities, RLS, functions, and every table!
 *  2) Complete Auth user directory via Supabase Auth Admin API (fallback/cross-check).
 *  3) Every table in public schema discovered dynamically from PostgREST OpenAPI spec
 *     (paginated in 1000-row batches so zero rows are ever truncated).
 *  4) Every file in all 10 Storage buckets (avatars, doctor-kyc-documents, prescriptions,
 *     consultation-files, ot-attachments, legal-documents, invoices, ebooks, strain-images,
 *     social-posts) with SHA-256 verification checksums.
 *
 * Required env vars:
 *   SOURCE_SUPABASE_URL           (e.g. https://shmbwdjuddvquszwkvuq.supabase.co)
 *   SOURCE_SUPABASE_SERVICE_KEY   (service_role key — NEVER commit!)
 * Optional env vars:
 *   SOURCE_DB_URL                 (direct postgres:// connection string for pg_dump)
 *
 * Usage:
 *   node scripts/migration/export-lovable-cloud.mjs --out /root/pyr-migration-export
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MANIFEST_CONFIG = JSON.parse(
  fs.readFileSync(path.join(__dirname, "core-functions.json"), "utf8"),
);

function parseArgs(argv) {
  const args = { outDir: path.join(__dirname, ".exports", `export-${Date.now()}`) };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === "--out" && argv[i + 1]) args.outDir = path.resolve(argv[++i]);
  }
  return args;
}

function sha256(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

async function apiJson(url, serviceKey, extraHeaders = {}) {
  const res = await fetch(url, {
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      Accept: "application/json",
      ...extraHeaders,
    },
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status} for ${url}: ${txt.slice(0, 300)}`);
  }
  return { res, data: await res.json() };
}

async function exportAuthUsers(baseUrl, serviceKey, outDir) {
  const users = [];
  let page = 1;
  const perPage = 1000;
  while (true) {
    const { data } = await apiJson(
      `${baseUrl}/auth/v1/admin/users?page=${page}&per_page=${perPage}`,
      serviceKey,
    );
    const batch = Array.isArray(data?.users) ? data.users : [];
    users.push(...batch);
    if (batch.length < perPage) break;
    page++;
  }
  const dest = path.join(outDir, "auth", "users.json");
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, JSON.stringify(users, null, 2), "utf8");
  return users.length;
}

async function discoverPublicTables(baseUrl, serviceKey) {
  const { data: spec } = await apiJson(`${baseUrl}/rest/v1/`, serviceKey);
  const paths = spec?.paths || {};
  const tables = [];
  for (const route of Object.keys(paths)) {
    if (!route.startsWith("/") || route === "/" || route.startsWith("/rpc/")) continue;
    const name = route.slice(1);
    if (paths[route]?.get) tables.push(name);
  }
  return tables.sort();
}

async function exportTableRows(baseUrl, serviceKey, tableName, outDir) {
  const rows = [];
  const pageSize = 1000;
  let offset = 0;
  while (true) {
    const url = `${baseUrl}/rest/v1/${encodeURIComponent(tableName)}?select=*`;
    const res = await fetch(url, {
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        Accept: "application/json",
        Range: `${offset}-${offset + pageSize - 1}`,
        Prefer: "count=exact",
      },
    });
    if (res.status === 416) break;
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      return { table: tableName, ok: false, rows: rows.length, error: `HTTP ${res.status}: ${txt.slice(0, 200)}` };
    }
    const batch = await res.json();
    if (!Array.isArray(batch) || batch.length === 0) break;
    rows.push(...batch);
    if (batch.length < pageSize) break;
    offset += pageSize;
  }
  const dest = path.join(outDir, "tables", `${tableName}.json`);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, JSON.stringify(rows, null, 2), "utf8");
  return { table: tableName, ok: true, rows: rows.length };
}

async function listBucketRecursive(baseUrl, serviceKey, bucketId, prefix = "", out = []) {
  let offset = 0;
  const limit = 100;
  while (true) {
    const res = await fetch(`${baseUrl}/storage/v1/object/list/${encodeURIComponent(bucketId)}`, {
      method: "POST",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ prefix, limit, offset, sortBy: { column: "name", order: "asc" } }),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      throw new Error(`Storage list ${bucketId}/${prefix} HTTP ${res.status}: ${txt.slice(0, 200)}`);
    }
    const items = await res.json();
    if (!Array.isArray(items) || items.length === 0) break;
    for (const item of items) {
      if (!item.name || item.name === ".emptyFolderPlaceholder") continue;
      const fullPath = prefix ? `${prefix}/${item.name}` : item.name;
      // Folders returned by Supabase Storage API have id === null
      if (item.id === null) {
        await listBucketRecursive(baseUrl, serviceKey, bucketId, fullPath, out);
      } else {
        out.push({
          path: fullPath,
          mime_type: item.metadata?.mimetype || "application/octet-stream",
          size: item.metadata?.size || null,
        });
      }
    }
    if (items.length < limit) break;
    offset += limit;
  }
  return out;
}

async function exportStorageBuckets(baseUrl, serviceKey, outDir) {
  const { data: liveBuckets } = await apiJson(`${baseUrl}/storage/v1/bucket`, serviceKey);
  const bucketIds = Array.from(
    new Set([
      ...MANIFEST_CONFIG.storage_buckets.map((b) => b.id),
      ...(Array.isArray(liveBuckets) ? liveBuckets.map((b) => b.id) : []),
    ]),
  ).sort();

  const summary = {};
  for (const bucketId of bucketIds) {
    const files = [];
    try {
      const entries = await listBucketRecursive(baseUrl, serviceKey, bucketId);
      for (const entry of entries) {
        const encodedPath = entry.path.split("/").map(encodeURIComponent).join("/");
        const dlRes = await fetch(
          `${baseUrl}/storage/v1/object/authenticated/${encodeURIComponent(bucketId)}/${encodedPath}`,
          {
            headers: {
              apikey: serviceKey,
              Authorization: `Bearer ${serviceKey}`,
            },
          },
        );
        if (!dlRes.ok) {
          files.push({ ...entry, ok: false, error: `HTTP ${dlRes.status}` });
          continue;
        }
        const buf = Buffer.from(await dlRes.arrayBuffer());
        const localPath = path.join(outDir, "storage", bucketId, ...entry.path.split("/"));
        fs.mkdirSync(path.dirname(localPath), { recursive: true });
        fs.writeFileSync(localPath, buf);
        files.push({
          path: entry.path,
          mime_type: dlRes.headers.get("content-type") || entry.mime_type,
          bytes: buf.length,
          sha256: sha256(buf),
          ok: true,
        });
      }
      summary[bucketId] = {
        ok: true,
        total_files: files.length,
        downloaded: files.filter((f) => f.ok).length,
        failed: files.filter((f) => !f.ok).length,
        files,
      };
    } catch (err) {
      summary[bucketId] = { ok: false, error: String(err.message || err), total_files: 0 };
    }
  }
  return summary;
}

async function main() {
  const args = parseArgs(process.argv);
  const baseUrl = (process.env.SOURCE_SUPABASE_URL || "").replace(/\/+$/, "");
  const serviceKey = process.env.SOURCE_SUPABASE_SERVICE_KEY || "";
  const dbUrl = process.env.SOURCE_DB_URL || "";

  if (!baseUrl || !serviceKey) {
    console.error("ERROR: Set SOURCE_SUPABASE_URL and SOURCE_SUPABASE_SERVICE_KEY.");
    process.exit(1);
  }

  fs.mkdirSync(args.outDir, { recursive: true });
  console.log(`[export] Target directory: ${args.outDir}`);

  // 1) Optional direct pg_dump (best fidelity for auth.users encrypted passwords + triggers)
  let pgDumpResult = { skipped: true };
  if (dbUrl) {
    const dumpPath = path.join(args.outDir, "full_database.dump");
    const authSqlPath = path.join(args.outDir, "auth_data_only.sql");
    try {
      execFileSync("pg_dump", [dbUrl, "--format=custom", "--no-owner", "--no-privileges", "--file", dumpPath], {
        stdio: "inherit",
      });
      execFileSync(
        "pg_dump",
        [
          dbUrl,
          "--data-only",
          "--inserts",
          "--on-conflict-do-nothing",
          "--schema=auth",
          "--table=auth.users",
          "--table=auth.identities",
          "--file",
          authSqlPath,
        ],
        { stdio: "inherit" },
      );
      pgDumpResult = {
        skipped: false,
        ok: true,
        full_dump_bytes: fs.statSync(dumpPath).size,
        auth_sql_bytes: fs.statSync(authSqlPath).size,
      };
    } catch (err) {
      pgDumpResult = { skipped: false, ok: false, error: String(err.message || err) };
    }
  }

  // 2) Auth Admin API export
  console.log("[export] Exporting Auth users...");
  const authUsersCount = await exportAuthUsers(baseUrl, serviceKey, args.outDir);
  console.log(`[export] Auth users exported: ${authUsersCount}`);

  // 3) Discover and export ALL public tables
  console.log("[export] Discovering public tables...");
  const tables = await discoverPublicTables(baseUrl, serviceKey);
  console.log(`[export] Found ${tables.length} public tables/views.`);
  const tableResults = [];
  for (const t of tables) {
    const res = await exportTableRows(baseUrl, serviceKey, t, args.outDir);
    tableResults.push(res);
    if (!res.ok) console.warn(`[export][WARN] ${t}: ${res.error}`);
  }

  // 4) Export ALL 10 Storage buckets
  console.log("[export] Exporting Storage buckets...");
  const storageSummary = await exportStorageBuckets(baseUrl, serviceKey, args.outDir);

  const manifest = {
    exported_at: new Date().toISOString(),
    source_url: baseUrl,
    pg_dump: pgDumpResult,
    auth_users_count: authUsersCount,
    tables_total: tableResults.length,
    tables_ok: tableResults.filter((r) => r.ok).length,
    tables_failed: tableResults.filter((r) => !r.ok),
    table_counts: Object.fromEntries(tableResults.filter((r) => r.ok).map((r) => [r.table, r.rows])),
    storage: Object.fromEntries(
      Object.entries(storageSummary).map(([k, v]) => [
        k,
        { ok: v.ok, total_files: v.total_files, downloaded: v.downloaded ?? 0, failed: v.failed ?? 0, error: v.error },
      ]),
    ),
  };

  fs.writeFileSync(path.join(args.outDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", "utf8");
  fs.writeFileSync(
    path.join(args.outDir, "storage-manifest.json"),
    JSON.stringify(storageSummary, null, 2) + "\n",
    "utf8",
  );

  console.log("\n=== EXPORT COMPLETE ===");
  console.log(JSON.stringify(manifest, null, 2));
}

main().catch((err) => {
  console.error("[export] FATAL:", err);
  process.exit(1);
});
