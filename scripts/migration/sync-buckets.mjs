#!/usr/bin/env node
import fs from "node:fs";

const SOURCE_URL = "https://shmbwdjuddvquszwkvuq.supabase.co";
const TARGET_URL = process.env.TARGET_SUPABASE_URL || "https://wodtrijccrliolbsvtyk.supabase.co";
const TARGET_KEY = process.env.TARGET_SUPABASE_SERVICE_KEY;

if (!TARGET_KEY) {
  console.error("TARGET_SUPABASE_SERVICE_KEY is required");
  process.exit(1);
}

// Read list of avatar files from storage_objects.sql
const sql = fs.readFileSync("/root/pyr-migration-export/storage_objects.sql", "utf8");
const lines = sql.split("\n");
const avatarFiles = [];
const socialFiles = [];

for (const line of lines) {
  if (line.startsWith("\\") || line.startsWith("--") || line.startsWith("SET") || line.startsWith("COPY")) continue;
  const parts = line.split("\t");
  if (parts.length >= 3) {
    const bucket = parts[1];
    const name = parts[2];
    if (bucket === "avatars") avatarFiles.push(name);
    else if (bucket === "social-posts") socialFiles.push(name);
  }
}

console.log(`Found ${avatarFiles.length} avatar files and ${socialFiles.length} social-posts files.`);

async function syncBucket(bucketId, files) {
  console.log(`\n=== SYNCING BUCKET: ${bucketId} (${files.length} files) ===`);
  let success = 0;
  let skipped = 0;
  let failed = 0;

  for (let i = 0; i < files.length; i++) {
    const name = files[i];
    const srcUrl = `${SOURCE_URL}/storage/v1/object/public/${bucketId}/${name}`;
    try {
      const getRes = await fetch(srcUrl);
      if (!getRes.ok) {
        skipped++;
        continue;
      }
      const contentType = getRes.headers.get("content-type") || "application/octet-stream";
      const buf = Buffer.from(await getRes.arrayBuffer());

      const encodedPath = name.split("/").map(encodeURIComponent).join("/");
      const uploadUrl = `${TARGET_URL}/storage/v1/object/${bucketId}/${encodedPath}`;
      const putRes = await fetch(uploadUrl, {
        method: "POST",
        headers: {
          apikey: TARGET_KEY,
          Authorization: `Bearer ${TARGET_KEY}`,
          "Content-Type": contentType,
          "x-upsert": "true",
        },
        body: buf,
      });

      if (putRes.ok) {
        success++;
      } else {
        const txt = await putRes.text().catch(() => "");
        console.error(`Failed uploading ${name} (${putRes.status}): ${txt.slice(0, 100)}`);
        failed++;
      }
    } catch (err) {
      console.error(`Error syncing ${name}: ${err.message}`);
      failed++;
    }
  }

  console.log(`Result for ${bucketId}: ${success} succeeded, ${skipped} skipped (not found), ${failed} failed.`);
}

await syncBucket("avatars", avatarFiles);
await syncBucket("social-posts", socialFiles);
