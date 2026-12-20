#!/usr/bin/env bash
set -uo pipefail
source /opt/plantayraiz/.env

EVO_URL="${EVOLUTION_API_URL:-https://whatsapp.plantayraiz.com.br}"
EVO_KEY="${EVOLUTION_API_KEY:-}"
EVO_INST="${EVOLUTION_INSTANCE:-plantayraiz}"

echo "=== SEARCH CHAT FOR clinicagsmed ==="
curl -s -X POST -H "apikey: $EVO_KEY" -H "Content-Type: application/json" \
  -d '{"where":{"name":{"$like":"%clinicagsmed%"}}}' \
  "$EVO_URL/chat/findChats/$EVO_INST" | jq .
