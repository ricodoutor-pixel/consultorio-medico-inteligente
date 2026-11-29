#!/usr/bin/env bash
# Planta y Raíz — Daily Independent Supabase Backup (VPS srv2036020)
# Runs via cron every day at 03:30 BRT (06:30 UTC).
# Keeps 14 days of compressed PostgreSQL dumps + integrity checks under /root/pyr-db-backups/.
#
# Required in /root/pyr-db-backups/.backup.env (chmod 600, NEVER committed):
#   BACKUP_DB_URL="postgresql://postgres.<ref>:<password>@aws-0-sa-east-1.pooler.supabase.com:5432/postgres?sslmode=require"
# Optional WhatsApp alert on failure only:
#   EVOLUTION_API_URL, EVOLUTION_API_KEY, EVOLUTION_INSTANCE, ADMIN_WHATSAPP

set -euo pipefail

BACKUP_ROOT="${BACKUP_ROOT:-/root/pyr-db-backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
ENV_FILE="${BACKUP_ROOT}/.backup.env"
STAMP="$(date -u +%Y-%m-%d_%H%M%S)"
OUT_DIR="${BACKUP_ROOT}/${STAMP}"

mkdir -p "${BACKUP_ROOT}"

if [ -f "${ENV_FILE}" ]; then
  # shellcheck disable=SC1090
  source "${ENV_FILE}"
fi

if [ -z "${BACKUP_DB_URL:-}" ]; then
  echo "[backup][ERROR] BACKUP_DB_URL is not set in ${ENV_FILE}" >&2
  exit 1
fi

alert_failure() {
  local reason="$1"
  echo "[backup][ERROR] ${reason}" >&2
  if [ -n "${EVOLUTION_API_URL:-}" ] && [ -n "${EVOLUTION_API_KEY:-}" ] && [ -n "${ADMIN_WHATSAPP:-}" ]; then
    local instance="${EVOLUTION_INSTANCE:-plantayraiz}"
    curl -sS -X POST "${EVOLUTION_API_URL%/}/message/sendText/${instance}" \
      -H "Content-Type: application/json" \
      -H "apikey: ${EVOLUTION_API_KEY}" \
      -d "{\"number\":\"${ADMIN_WHATSAPP}\",\"text\":\"[ALERTA BACKUP DB] Falha no backup diário do Supabase (${STAMP}): ${reason}\"}" >/dev/null || true
  fi
}

mkdir -p "${OUT_DIR}"
DUMP_FILE="${OUT_DIR}/plantayraiz_${STAMP}.dump"
CHECKSUM_FILE="${OUT_DIR}/SHA256SUMS"

if ! pg_dump "${BACKUP_DB_URL}" --format=custom --compress=9 --no-owner --no-privileges --file="${DUMP_FILE}"; then
  alert_failure "pg_dump retornou erro"
  rm -rf "${OUT_DIR}"
  exit 1
fi

SIZE_BYTES="$(stat -c%s "${DUMP_FILE}" 2>/dev/null || wc -c < "${DUMP_FILE}")"
if [ "${SIZE_BYTES}" -lt 10240 ]; then
  alert_failure "dump suspeito/pequeno demais (${SIZE_BYTES} bytes)"
  exit 1
fi

# Verify archive readability via pg_restore --list
if ! pg_restore --list "${DUMP_FILE}" >/dev/null 2>&1; then
  alert_failure "pg_restore --list falhou na verificação de integridade"
  exit 1
fi

sha256sum "${DUMP_FILE}" > "${CHECKSUM_FILE}"
chmod 600 "${DUMP_FILE}" "${CHECKSUM_FILE}"

# Prune backups older than RETENTION_DAYS
find "${BACKUP_ROOT}" -maxdepth 1 -mindepth 1 -type d -name "20*" -mtime +"${RETENTION_DAYS}" -exec rm -rf {} +

echo "[backup][OK] ${DUMP_FILE} (${SIZE_BYTES} bytes, verified with pg_restore --list)"
