#!/usr/bin/env node
/**
 * Prepares an ordered, target-project-ref-rewritten SQL migration bundle for an
 * independent Supabase project (never touches production client.ts or config.toml).
 *
 * Usage:
 *   node scripts/migration/prepare-schema.mjs --target-ref <PROJECT_REF> [--out <DIR>]
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  assertValidProjectRef,
  buildOrderedMigrationPlan,
  rewriteSqlProjectRefs,
} from "./migration-utils.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..");

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i++) {
    const k = argv[i];
    if (k === "--target-ref" && argv[i + 1]) args.targetRef = argv[++i];
    else if (k === "--out" && argv[i + 1]) args.outDir = argv[++i];
  }
  return args;
}

function buildPreflightSql(buckets) {
  const lines = [
    "-- Preflight bootstrap for independent Supabase (extensions + storage buckets)",
    "-- Safe to re-run (idempotent).",
    "CREATE EXTENSION IF NOT EXISTS pgcrypto;",
    "CREATE EXTENSION IF NOT EXISTS \"uuid-ossp\";",
    "CREATE EXTENSION IF NOT EXISTS pg_trgm;",
    "DO $$ BEGIN CREATE EXTENSION IF NOT EXISTS pg_net; EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'pg_net skipped: %', SQLERRM; END $$;",
    "DO $$ BEGIN CREATE EXTENSION IF NOT EXISTS pg_cron; EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'pg_cron skipped: %', SQLERRM; END $$;",
    "DO $$ BEGIN CREATE EXTENSION IF NOT EXISTS pgmq; EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'pgmq skipped: %', SQLERRM; END $$;",
    "",
    "-- Ensure all 10 storage buckets exist with exact public/private visibility",
  ];
  for (const b of buckets) {
    const sizeVal = b.file_size_limit ? String(b.file_size_limit) : "NULL";
    lines.push(
      `INSERT INTO storage.buckets (id, name, public, file_size_limit) VALUES ('${b.id}', '${b.id}', ${b.public ? "true" : "false"}, ${sizeVal}) ON CONFLICT (id) DO UPDATE SET public = EXCLUDED.public;`,
    );
  }
  return lines.join("\n") + "\n";
}

function main() {
  const args = parseArgs(process.argv);
  if (!args.targetRef) {
    console.error("Usage: node scripts/migration/prepare-schema.mjs --target-ref <PROJECT_REF> [--out <DIR>]");
    process.exit(1);
  }
  const targetRef = assertValidProjectRef(args.targetRef);
  const outDir = args.outDir
    ? path.resolve(args.outDir)
    : path.join(__dirname, ".generated", targetRef);

  const manifest = JSON.parse(
    fs.readFileSync(path.join(__dirname, "core-functions.json"), "utf8"),
  );
  const supaDir = path.join(REPO_ROOT, "supabase", "migrations");
  const drizDir = path.join(REPO_ROOT, "drizzle", "migrations");

  const supaFiles = fs.existsSync(supaDir) ? fs.readdirSync(supaDir) : [];
  const drizFiles = fs.existsSync(drizDir) ? fs.readdirSync(drizDir) : [];
  const plan = buildOrderedMigrationPlan(supaFiles, drizFiles);

  const sqlOutDir = path.join(outDir, "sql");
  fs.mkdirSync(sqlOutDir, { recursive: true });

  // 0000_preflight.sql
  fs.writeFileSync(
    path.join(sqlOutDir, "0000_preflight_extensions_and_buckets.sql"),
    buildPreflightSql(manifest.storage_buckets),
    "utf8",
  );

  let totalRewrites = 0;
  const rewrittenFiles = [];

  for (const step of plan) {
    const srcPath =
      step.source === "supabase"
        ? path.join(supaDir, step.filename)
        : path.join(drizDir, step.filename);
    const rawSql = fs.readFileSync(srcPath, "utf8");
    const { sql, replacements } = rewriteSqlProjectRefs(rawSql, targetRef);
    if (replacements > 0) {
      totalRewrites += replacements;
      rewrittenFiles.push({ source: step.source, filename: step.filename, replacements });
    }
    const outName = `${step.orderKey}_${step.source}_${step.filename}`;
    fs.writeFileSync(path.join(sqlOutDir, outName), sql, "utf8");
  }

  // Generate idempotent apply-all.sh runner (logs each file, skips benign already-exists notices, tracks failures)
  const runnerSh = `#!/usr/bin/env bash
set -uo pipefail

if [ -z "\${TARGET_DB_URL:-}" ]; then
  echo "ERROR: Set TARGET_DB_URL (Postgres connection string with sslmode=require) before running."
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "\${BASH_SOURCE[0]}")" && pwd)"
SQL_DIR="\$SCRIPT_DIR/sql"
LOG_FILE="\$SCRIPT_DIR/apply-schema.log"
ERR_FILE="\$SCRIPT_DIR/apply-schema-errors.log"
: > "\$LOG_FILE"
: > "\$ERR_FILE"

echo "Applying migrations to target project ${targetRef}..."
TOTAL=0
OK=0
WARN=0

for f in "\$SQL_DIR"/*.sql; do
  TOTAL=\$((TOTAL + 1))
  base="$(basename "\$f")"
  if psql "\$TARGET_DB_URL" -v ON_ERROR_STOP=1 -q -f "\$f" >> "\$LOG_FILE" 2>> "\$ERR_FILE"; then
    OK=\$((OK + 1))
  else
    WARN=\$((WARN + 1))
    echo "[WARN] \$base returned non-zero (see apply-schema-errors.log)" | tee -a "\$LOG_FILE"
  fi
done

echo "Completed: \$OK/\$TOTAL clean, \$WARN with warnings. Inspect \$ERR_FILE before proceeding to data import."
`;

  const runnerPath = path.join(outDir, "apply-all.sh");
  fs.writeFileSync(runnerPath, runnerSh, { encoding: "utf8", mode: 0o755 });

  const summary = {
    generated_at: new Date().toISOString(),
    target_project_ref: targetRef,
    total_sql_files: plan.length + 1,
    supabase_migrations: plan.filter((p) => p.source === "supabase").length,
    drizzle_migrations: plan.filter((p) => p.source === "drizzle").length,
    project_ref_rewrites: totalRewrites,
    rewritten_files: rewrittenFiles,
    storage_buckets: manifest.storage_buckets.map((b) => b.id),
  };
  fs.writeFileSync(
    path.join(outDir, "schema-bundle-manifest.json"),
    JSON.stringify(summary, null, 2) + "\n",
    "utf8",
  );

  console.log(JSON.stringify(summary, null, 2));
}

main();
