#!/usr/bin/env bash
# Batimento da Planta y Raíz (VPS srv2036020) — roda a cada 6 h pelo cron.
# Confere o projeto oficial (banco, login e funções) e a VPS (site, WhatsApp, vídeo,
# robôs, disco, backup e reserva). Se algo falhar, avisa o Dr. Edilson no WhatsApp
# e contato@plantayraiz.com.br por e-mail. Nunca altera nada.
#
#   heartbeat.sh             -> checagem completa (alerta só se falhar)
#   heartbeat.sh --test      -> checagem completa e envia o resultado mesmo se tudo OK
#   heartbeat.sh --alert "x" -> só envia o alerta "x" (usado por outros scripts)
#
# /opt/pyr-heartbeat/.env (chmod 600, nunca no Git):
#   SUPABASE_URL, SUPABASE_ANON_KEY            projeto oficial
#   EVOLUTION_API_URL, EVOLUTION_API_KEY, EVOLUTION_INSTANCE, ADMIN_WHATSAPP
#   SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, ALERT_EMAIL
set -uo pipefail
export LC_ALL=C
DIR="${HEARTBEAT_DIR:-/opt/pyr-heartbeat}"
# shellcheck disable=SC1091
source "${DIR}/.env"
NOW="$(TZ=America/Sao_Paulo date '+%d/%m/%Y %H:%M')"

send_whatsapp() {
  [ -n "${EVOLUTION_API_URL:-}" ] && [ -n "${ADMIN_WHATSAPP:-}" ] || return 1
  python3 -c 'import json,sys; print(json.dumps({"number": sys.argv[1], "text": sys.argv[2]}))' "${ADMIN_WHATSAPP}" "$1" \
    | curl -s -m 20 -o /dev/null -w '%{http_code}' -X POST "${EVOLUTION_API_URL%/}/message/sendText/${EVOLUTION_INSTANCE:-plantayraiz}" \
        -H "Content-Type: application/json" -H "apikey: ${EVOLUTION_API_KEY}" --data-binary @- | grep -q '^20'
}

send_email() {
  [ -n "${SMTP_HOST:-}" ] && [ -n "${ALERT_EMAIL:-}" ] || return 1
  local subject="$1" body="$2" mail
  mail="$(mktemp)"
  {
    echo "From: Planta y Raiz Monitor <${SMTP_USER}>"
    echo "To: ${ALERT_EMAIL}"
    echo "Subject: =?UTF-8?B?$(printf '%s' "${subject}" | base64 -w0)?="
    echo "MIME-Version: 1.0"
    echo "Content-Type: text/plain; charset=UTF-8"
    echo "Content-Transfer-Encoding: 8bit"
    echo
    printf '%s\n' "${body}"
  } > "${mail}"
  curl -s -m 30 --ssl-reqd "smtps://${SMTP_HOST}:${SMTP_PORT:-465}" --user "${SMTP_USER}:${SMTP_PASS}" \
    --mail-from "${SMTP_USER}" --mail-rcpt "${ALERT_EMAIL}" --upload-file "${mail}"
  local rc=$?
  rm -f "${mail}"
  return ${rc}
}

notify() { # $1 = assunto, $2 = texto
  local wa="falhou" em="falhou"
  send_whatsapp "$2" && wa="ok"
  send_email "$1" "$2" && em="ok"
  echo "[heartbeat] aviso enviado: whatsapp=${wa} email=${em}"
}

if [ "${1:-}" = "--alert" ]; then
  notify "ALERTA Planta y Raiz" "🚨 Planta y Raiz — ${NOW}
${2:-alerta sem detalhe}"
  exit 0
fi

FAILS=()
OKS=()
check() { # nome, comando
  local name="$1"; shift
  if "$@" >/dev/null 2>&1; then OKS+=("✅ ${name}"); else FAILS+=("❌ ${name}"); fi
}
http_ok() { # url [cabeçalhos...]
  local url="$1"; shift
  local code
  code="$(curl -s -m 20 -o /dev/null -w '%{http_code}' "$@" "${url}")"
  [[ "${code}" =~ ^2 ]]
}

A="${SUPABASE_URL%/}"
check "Projeto oficial: banco (REST)" http_ok "${A}/rest/v1/doctors_public?select=id&limit=1" -H "apikey: ${SUPABASE_ANON_KEY}"
check "Projeto oficial: login (Auth)" http_ok "${A}/auth/v1/health" -H "apikey: ${SUPABASE_ANON_KEY}"
check "Projeto oficial: funções (/health)" http_ok "${A}/functions/v1/health" -H "apikey: ${SUPABASE_ANON_KEY}"
check "Site plantayraiz.com.br" http_ok "https://plantayraiz.com.br/" -L
check "VPS: WhatsApp (Evolution) no ar" http_ok "${EVOLUTION_API_URL%/}/"
check "VPS: número de WhatsApp conectado" bash -c "curl -s -m 20 '${EVOLUTION_API_URL%/}/instance/connectionState/${EVOLUTION_INSTANCE:-plantayraiz}' -H 'apikey: ${EVOLUTION_API_KEY}' | grep -q '\"state\":\"open\"'"
check "VPS: vídeo (meet.plantayraiz.com.br)" http_ok "https://meet.plantayraiz.com.br/"
check "VPS: robô Brisa online (PM2)" bash -c "pm2 jlist | python3 -c \"import sys,json; sys.exit(0 if any(p['name']=='brisa-live-responder' and p['pm2_env']['status']=='online' for p in json.load(sys.stdin)) else 1)\""
check "VPS: disco abaixo de 85%" bash -c "[ \$(df --output=pcent / | tail -1 | tr -dc 0-9) -lt 85 ]"
check "VPS: backup do banco nas últimas 30 h" bash -c "find /root/pyr-db-backups -name 'plantayraiz_*.dump' -mmin -1800 | grep -q ."
check "VPS: banco de reserva respondendo" bash -c "docker exec pyr-reserva-db pg_isready -q"

STATUS="$(printf '%s\n' "${FAILS[@]+"${FAILS[@]}"}" "${OKS[@]}" | sed '/^$/d')"
echo "[heartbeat] ${NOW} falhas=${#FAILS[@]}"
echo "${STATUS}"

# Limite de envio da caixa contato@ (Hostinger Business Starter: 1.000 e-mails em 24 h corridas).
# Remetentes nela: e-mails de login do Supabase (teto de 30/h = 720/dia) e este batimento.
# Conta os e-mails de login das últimas 24 h e, a partir de 70% do limite, avisa SÓ por e-mail.
# Nunca desliga nada. (Conta o último envio de cada conta: é um piso, não o total exato.)
MAIL_DAILY_LIMIT="${MAIL_DAILY_LIMIT:-1000}"
MAIL_WARN_PCT="${MAIL_WARN_PCT:-70}"
MAIL_WARN_STAMP="${DIR}/.mail-limit-warned"
if [ -r /root/pyr-migration-export/.target.env ]; then
  AUTH_MAILS_24H="$(set -a; source /root/pyr-migration-export/.target.env; set +a; psql "${TARGET_DB_URL}" -At -c "
    select coalesce(sum(n),0) from (
      select count(*) n from auth.users where confirmation_sent_at > now() - interval '24 hours'
      union all select count(*) from auth.users where recovery_sent_at > now() - interval '24 hours'
      union all select count(*) from auth.users where email_change_sent_at > now() - interval '24 hours'
    ) s;" 2>/dev/null)"
  if [[ "${AUTH_MAILS_24H}" =~ ^[0-9]+$ ]]; then
    MAIL_USED=$((AUTH_MAILS_24H + 4))
    OKS+=("✅ E-mails da contato@ nas últimas 24 h: ~${MAIL_USED} de ${MAIL_DAILY_LIMIT}")
    if [ $((MAIL_USED * 100)) -ge $((MAIL_DAILY_LIMIT * MAIL_WARN_PCT)) ]; then
      # No máximo um aviso a cada 6 h (o próprio batimento).
      if [ -z "$(find "${MAIL_WARN_STAMP}" -mmin -350 2>/dev/null)" ]; then
        send_email "AVISO Planta y Raiz: e-mails perto do limite diário" "⚠️ Planta y Raiz — ${NOW}
A caixa contato@plantayraiz.com.br enviou cerca de ${MAIL_USED} e-mails nas últimas 24 h (limite da Hostinger: ${MAIL_DAILY_LIMIT}/dia).
Acima do limite, e-mails de confirmação de cadastro e de troca de senha podem atrasar.
Nada foi desligado. Decida se quer reduzir o teto de 30/h do Supabase ou ampliar o plano da caixa." && touch "${MAIL_WARN_STAMP}"
        echo "[heartbeat] aviso de limite de e-mail enviado (${MAIL_USED}/${MAIL_DAILY_LIMIT})"
      fi
    fi
  fi
fi
STATUS="$(printf '%s\n' "${FAILS[@]+"${FAILS[@]}"}" "${OKS[@]}" | sed '/^$/d')"

if [ "${#FAILS[@]}" -gt 0 ]; then
  notify "ALERTA Planta y Raiz: ${#FAILS[@]} falha(s)" "🚨 Batimento Planta y Raiz — ${NOW}
${STATUS}

Plano de emergência: docs/PLANO_EMERGENCIA_BANCO.md"
  exit 1
elif [ "${1:-}" = "--test" ]; then
  notify "Teste do batimento Planta y Raiz: tudo OK" "✅ Teste do batimento Planta y Raiz — ${NOW}
${STATUS}"
fi
