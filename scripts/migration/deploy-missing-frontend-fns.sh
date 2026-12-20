#!/usr/bin/env bash
set -uo pipefail
set -a
source /root/pyr-migration-export/.target.env
set +a

cd /opt/plantayraiz
SUPA_BIN=$(command -v supabase || echo "npx supabase")

# Priority order: core user-facing & clinical functions first, then auxiliary
FNS=(
  ai-gateway agent-chat brisa-chat verdinho-chat regulatory-assistant triage-summary
  ebook-capture saude-verde-book saude-verde-subscribe process-saude-plus-subscription
  nps-submit nps-summary nps-alerts system-health uptime-monitor health-check
  visitor-tracking brisa-channels-status brisa-whatsapp-qr brisa-waha-connect
  capture-user-location category-chat sre-alert sentry-config send-meta-capi
  brisa-reports brisa-retention brisa-triage-closer ai-error-gateway admin-brisa-test-send
  auto-badge-check gamification-check-meta admin-meta-post brisa-lead-hunter brisa-social-manager
  analyze-activity-cardio analyze-heart-sound analyze-lung-sound analyze-tremor analyze-urine-dipstick
  air-quality-lookup maps-route-eta maps-timezone cron-master-healthcheck
  paciente-teste-ai publish-to-instagram social-analytics submit-sitemap-gsc
  manus-growth-agent manus-sentinel cleanup-test-seeds
)

echo "=== DEPLOYING MISSING FRONTEND FUNCTIONS IN BATCHES OF 10 ==="
OK=0
FAIL=0
BATCH=()
for fn in "${FNS[@]}"; do
  [ -f "/opt/plantayraiz/supabase/functions/$fn/index.ts" ] || continue
  BATCH+=("$fn")
  if [ "${#BATCH[@]}" -eq 10 ]; then
    echo ">>> Deploying batch: ${BATCH[*]}"
    if $SUPA_BIN functions deploy "${BATCH[@]}" --project-ref wodtrijccrliolbsvtyk --no-verify-jwt --use-api --yes 2>&1; then
      OK=$((OK + ${#BATCH[@]}))
    else
      echo "Batch failed, trying one by one..."
      for s in "${BATCH[@]}"; do
        if $SUPA_BIN functions deploy "$s" --project-ref wodtrijccrliolbsvtyk --no-verify-jwt --use-api --yes 2>&1 | tail -n 3; then
          OK=$((OK + 1))
        else
          FAIL=$((FAIL + 1))
          echo "FAILED: $s"
        fi
      done
    fi
    BATCH=()
  fi
done

if [ "${#BATCH[@]}" -gt 0 ]; then
  echo ">>> Deploying final batch: ${BATCH[*]}"
  if $SUPA_BIN functions deploy "${BATCH[@]}" --project-ref wodtrijccrliolbsvtyk --no-verify-jwt --use-api --yes 2>&1; then
    OK=$((OK + ${#BATCH[@]}))
  else
    for s in "${BATCH[@]}"; do
      if $SUPA_BIN functions deploy "$s" --project-ref wodtrijccrliolbsvtyk --no-verify-jwt --use-api --yes 2>&1 | tail -n 3; then
        OK=$((OK + 1))
      else
        FAIL=$((FAIL + 1))
        echo "FAILED: $s"
      fi
    done
  fi
fi

TOTAL_NOW=$(curl -sS -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" "https://api.supabase.com/v1/projects/wodtrijccrliolbsvtyk/functions" | jq 'length')
echo "=== DONE: ok=$OK fail=$FAIL | total_deployed_on_target=$TOTAL_NOW ==="
