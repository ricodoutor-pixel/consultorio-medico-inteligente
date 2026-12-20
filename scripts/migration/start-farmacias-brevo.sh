#!/usr/bin/env bash
set -euo pipefail
mkdir -p /root/pyr-migration-export
sed -i 's/\r$//' /root/pyr-migration-export/send-farmacias-brevo.mjs
if [ -f /tmp/farmacias-brevo.pid ]; then
  OLD_PID=$(cat /tmp/farmacias-brevo.pid || true)
  if [ -n "$OLD_PID" ] && kill -0 "$OLD_PID" 2>/dev/null; then
    kill "$OLD_PID" || true
  fi
fi
set -a
source /opt/plantayraiz/.env
set +a
nohup node /root/pyr-migration-export/send-farmacias-brevo.mjs --interval-ms=780000 > /var/log/farmacias-brevo-20261210.log 2>&1 < /dev/null &
echo $! > /tmp/farmacias-brevo.pid
sleep 4
echo "PID=$(cat /tmp/farmacias-brevo.pid)"
cat /var/log/farmacias-brevo-20261210.log
