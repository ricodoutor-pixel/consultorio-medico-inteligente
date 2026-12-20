#!/usr/bin/env bash
set -uo pipefail
source /opt/plantayraiz/.env
EVO_KEY="${EVOLUTION_API_KEY_VPS:-$EVOLUTION_API_KEY}"
RES=$(curl -sS -H "apikey: $EVO_KEY" "https://whatsapp.plantayraiz.com.br/instance/connect/plantayraiz")
echo "$RES" | jq -c '{pairingCode, has_base64: (.base64 != null), count}' 2>/dev/null || echo "$RES" | head -c 250
sleep 6
curl -sS -H "apikey: $EVO_KEY" "https://whatsapp.plantayraiz.com.br/instance/connectionState/plantayraiz"
echo ""
