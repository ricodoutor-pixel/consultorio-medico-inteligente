#!/usr/bin/env bash
# Restaura o backup diário do projeto oficial no banco de reserva da VPS.
# Roda pelo cron depois do backup das 06:30 UTC. Nunca altera o projeto oficial:
# só LÊ dele para comparar contagens.
#
# Resultado:
#   plantayraiz_reserva            -> cópia mais recente (já conferida)
#   plantayraiz_reserva_AAAAMMDD   -> cópias anteriores (até 7 no total)
# Relatório: /var/log/pyr-reserva.log  e  /opt/pyr-reserva/ultimo-relatorio.txt
#
# Precisa de:
#   /opt/pyr-reserva/.env                    POSTGRES_PASSWORD (banco de reserva)
#   /root/pyr-db-backups/.backup.env          BACKUP_DB_URL (projeto oficial, só leitura)
#   Opcional para alerta de falha: /root/pyr-heartbeat/.env (ver heartbeat.sh)
set -euo pipefail
export LC_ALL=C

RESERVA_DIR="${RESERVA_DIR:-/opt/pyr-reserva}"
BACKUP_ROOT="${BACKUP_ROOT:-/root/pyr-db-backups}"
KEEP="${KEEP:-7}"
REPORT="${RESERVA_DIR}/ultimo-relatorio.txt"

# shellcheck disable=SC1091
source "${RESERVA_DIR}/.env"
# shellcheck disable=SC1091
source "${BACKUP_ROOT}/.backup.env"

export PGPASSWORD="${POSTGRES_PASSWORD}"
R_CONN="host=127.0.0.1 port=55432 user=postgres"
rpsql() { psql "${R_CONN} dbname=$1" -v ON_ERROR_STOP=1 -At "${@:2}"; }

alert() {
  if [ -x /opt/pyr-heartbeat/heartbeat.sh ]; then
    /opt/pyr-heartbeat/heartbeat.sh --alert "Banco de reserva: $1" || true
  fi
}
trap 'alert "falha na restauração diária (linha ${LINENO}). Veja /var/log/pyr-reserva.log"' ERR

DUMP="$(ls -1t "${BACKUP_ROOT}"/20*/plantayraiz_*.dump | head -1)"
STAMP="$(basename "$(dirname "${DUMP}")" | cut -d_ -f1 | tr -d -)"
NEW="plantayraiz_reserva_novo"
START="$(date +%s)"
echo "[reserva] $(date -u +%FT%TZ) restaurando ${DUMP}"

rpsql postgres -c "drop database if exists ${NEW}" >/dev/null
rpsql postgres -c "create database ${NEW}" >/dev/null

# Sem o esquema cron: a reserva NUNCA executa rotinas (WhatsApp, cobranças, funções).
# Erros de objetos exclusivos da plataforma (ex.: extensões gerenciadas) são tolerados;
# a conferência abaixo decide se a cópia é válida.
trap - ERR
set +e
pg_restore --dbname="${R_CONN} dbname=${NEW}" --no-owner --no-privileges \
  --exclude-schema=cron "${DUMP}" > "${RESERVA_DIR}/restore-erros.log" 2>&1
RESTORE_RC=$?
set -e
trap 'alert "falha na restauração diária (linha ${LINENO}). Veja /var/log/pyr-reserva.log"' ERR
RESTORE_ERRORS="$(grep -c '^pg_restore: error' "${RESERVA_DIR}/restore-erros.log" || true)"
ELAPSED=$(( $(date +%s) - START ))

# Conferência: contagem exata de linhas de todas as tabelas (public, auth, storage) na reserva x projeto oficial.
COUNT_SQL="
select n.nspname||'.'||c.relname,
  (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', n.nspname, c.relname), false, true, '')))[1]::text
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where c.relkind in ('r','p') and not c.relispartition and n.nspname in ('public','auth','storage')"
count_all() { # $1 = conexão psql (uma única conexão, só leitura)
  psql "$1" -At -F '|' -c "${COUNT_SQL}" | LC_ALL=C sort
}
count_all "${R_CONN} dbname=${NEW}" > "${RESERVA_DIR}/contagem-reserva.txt"
count_all "${BACKUP_DB_URL}" > "${RESERVA_DIR}/contagem-oficial.txt"

TABLES_A="$(wc -l < "${RESERVA_DIR}/contagem-oficial.txt")"
TABLES_R="$(wc -l < "${RESERVA_DIR}/contagem-reserva.txt")"
ROWS_A="$(awk -F'|' '{s+=$2} END {print s+0}' "${RESERVA_DIR}/contagem-oficial.txt")"
ROWS_R="$(awk -F'|' '{s+=$2} END {print s+0}' "${RESERVA_DIR}/contagem-reserva.txt")"
MISSING="$(join -t'|' -v1 <(cut -d'|' -f1 "${RESERVA_DIR}/contagem-oficial.txt") <(cut -d'|' -f1 "${RESERVA_DIR}/contagem-reserva.txt") | wc -l)"
DIFF_LINES="$(join -t'|' "${RESERVA_DIR}/contagem-oficial.txt" "${RESERVA_DIR}/contagem-reserva.txt" | awk -F'|' '$2!=$3' )"
DIFF_COUNT="$(printf '%s' "${DIFF_LINES}" | grep -c . || true)"

{
  echo "Banco de reserva — $(date -u +%FT%TZ)"
  echo "Backup restaurado: ${DUMP}"
  echo "Tempo de restauração + conferência: ${ELAPSED}s (pg_restore rc=${RESTORE_RC}, erros tolerados=${RESTORE_ERRORS})"
  echo "Tabelas: oficial=${TABLES_A} reserva=${TABLES_R} faltando=${MISSING}"
  echo "Linhas:  oficial=${ROWS_A} reserva=${ROWS_R}"
  echo "Tabelas com contagem diferente (normal: o oficial continuou recebendo dados depois do backup): ${DIFF_COUNT}"
  printf '%s\n' "${DIFF_LINES}" | head -40 | awk -F'|' 'NF==3 {printf "  %s oficial=%s reserva=%s\n", $1, $2, $3}'
} | tee "${REPORT}"

if [ "${MISSING}" -gt 0 ] || [ "${TABLES_R}" -eq 0 ]; then
  alert "restauração incompleta (${MISSING} tabelas faltando). A reserva anterior foi mantida."
  rpsql postgres -c "drop database if exists ${NEW}" >/dev/null
  exit 1
fi

# Troca: a atual vira cópia datada; a nova vira plantayraiz_reserva.
rpsql postgres -c "select pg_terminate_backend(pid) from pg_stat_activity where datname in ('plantayraiz_reserva','${NEW}') and pid<>pg_backend_pid()" >/dev/null
if [ "$(rpsql postgres -c "select count(*) from pg_database where datname='plantayraiz_reserva'")" = "1" ]; then
  PREV="$(rpsql postgres -c "select coalesce(shobj_description(oid,'pg_database'),'') from pg_database where datname='plantayraiz_reserva'")"
  PREV="${PREV:-anterior$(date -u +%H%M%S)}"
  rpsql postgres -c "drop database if exists plantayraiz_reserva_${PREV}" >/dev/null
  rpsql postgres -c "alter database plantayraiz_reserva rename to plantayraiz_reserva_${PREV}" >/dev/null
fi
rpsql postgres -c "alter database ${NEW} rename to plantayraiz_reserva" >/dev/null
rpsql postgres -c "comment on database plantayraiz_reserva is '${STAMP}'" >/dev/null

# Mantém no total ${KEEP} cópias (a atual + as datadas mais recentes).
rpsql postgres -c "select datname from pg_database where datname like 'plantayraiz_reserva_%' and datname<>'${NEW}' order by datname desc" \
  | tail -n +"${KEEP}" | while read -r old; do
      rpsql postgres -c "drop database if exists ${old}" >/dev/null
      echo "[reserva] cópia antiga removida: ${old}"
    done

echo "[reserva] OK plantayraiz_reserva = backup ${STAMP}; cópias: $(rpsql postgres -c "select string_agg(datname, ', ' order by datname) from pg_database where datname like 'plantayraiz_reserva%'")"
