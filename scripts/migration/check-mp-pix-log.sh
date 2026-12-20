#!/usr/bin/env bash
set -euo pipefail
source /root/pyr-migration-export/.target.env
START=$(date -u -d '20 minutes ago' '+%Y-%m-%dT%H:%M:%SZ')
END=$(date -u '+%Y-%m-%dT%H:%M:%SZ')
curl -sS -G -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" \
  "https://api.supabase.com/v1/projects/wodtrijccrliolbsvtyk/analytics/endpoints/logs" \
  --data-urlencode "iso_timestamp_start=$START" \
  --data-urlencode "iso_timestamp_end=$END" \
  --data-urlencode "sql=select timestamp, event_message from function_logs order by timestamp desc limit 20" | \
  node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8")); if (!d.result) console.log(JSON.stringify(d).slice(0,500)); else for (const r of d.result) console.log(r.timestamp, r.event_message);'
