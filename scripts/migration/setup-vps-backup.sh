#!/usr/bin/env bash
set -uo pipefail

source /root/pyr-migration-export/.target.env

cat << EOF > /root/pyr-db-backups/.backup.env
BACKUP_DB_URL="$TARGET_DB_URL"
EOF
chmod 600 /root/pyr-db-backups/.backup.env
chmod 700 /root/pyr-db-backups/daily-supabase-backup.sh

echo "=== TESTING FIRST DAILY BACKUP RUN ==="
bash /root/pyr-db-backups/daily-supabase-backup.sh

echo "=== CHECKING BACKUP OUTPUT ==="
ls -lh /root/pyr-db-backups/
ls -lh /root/pyr-db-backups/20*/*

# Configure crontab for daily backup at 03:30 BRT (06:30 UTC)
if ! crontab -l 2>/dev/null | grep -q "daily-supabase-backup.sh"; then
  (crontab -l 2>/dev/null; echo "30 6 * * * /root/pyr-db-backups/daily-supabase-backup.sh >> /var/log/pyr-daily-backup.log 2>&1") | crontab -
  echo "Cron job registered: 30 6 * * * /root/pyr-db-backups/daily-supabase-backup.sh"
else
  echo "Cron job already present."
fi
