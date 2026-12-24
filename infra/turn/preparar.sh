#!/usr/bin/env bash
# Gera o turnserver.conf do TURN nesta VPS. Cria o segredo só na primeira vez e não o mostra.
# Não abre portas nem inicia o serviço. Uso: ./preparar.sh IP_PUBLICO
set -euo pipefail
cd "$(dirname "$0")"

ip="${1:-}"
if [[ ! "$ip" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]]; then
  echo "Uso: ./preparar.sh IP_PUBLICO" >&2
  exit 1
fi
if ! ip -4 -o addr show | grep -qF " $ip/"; then
  echo "Este servidor não tem o endereço $ip." >&2
  exit 1
fi

umask 077
[ -s segredo ] || openssl rand -hex 32 > segredo

conf="$(<turnserver.conf.modelo)"
conf="${conf//__IP__/$ip}"
conf="${conf//__SEGREDO__/$(<segredo)}"
printf '%s\n' "$conf" > turnserver.conf
# O coturn roda como nobody:nogroup (65534) dentro do contêiner.
chgrp 65534 turnserver.conf
chmod 640 turnserver.conf
echo "turnserver.conf pronto para $ip. O segredo está em $(pwd)/segredo (não mostrar nem versionar)."
