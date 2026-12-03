#!/usr/bin/env bash
# Vigia de 48 h (03/12/2026 → 05/12/2026 21:30): avisa se algo ainda tenta falar com o Lovable
# (shmbwdjuddvquszwkvuq, lovable.dev, lovable.app). Só lê; nunca altera nada.
# Cron: 0 * * * * /opt/pyr-heartbeat/lovable-watch.sh >> /var/log/pyr-lovable-watch.log 2>&1
# Avisos: e-mail para contato@ pelo batimento (heartbeat.sh --alert), uma vez por achado.
set -uo pipefail
export LC_ALL=C
DEADLINE="2026-12-06T00:30:00Z"   # 05/12 21:30 (Brasília)
[ "$(date -u +%s)" -gt "$(date -u -d "$DEADLINE" +%s)" ] && { echo "[lovable-watch] prazo de 48 h encerrado"; exit 0; }

PAT='shmbwdjuddvquszwkvuq|lovable\.dev|lovable\.app|lovableproject'
STATE=/opt/pyr-heartbeat/.lovable-watch
mkdir -p "$STATE"
NOW="$(TZ=America/Sao_Paulo date '+%d/%m %H:%M')"
FOUND=()

# 1) Robôs PM2: linhas novas de log desde a última hora.
while IFS= read -r f; do
  hits=$(find "$f" -mmin -65 -type f -print0 2>/dev/null | xargs -0 -r grep -Eh "$PAT" 2>/dev/null | tail -3)
  [ -n "$hits" ] && FOUND+=("PM2 $(basename "$f"): $(echo "$hits" | head -c 300)")
done < <(ls /root/.pm2/logs/*.log 2>/dev/null)

# 2) n8n: workflows ativos que citam o Lovable e execuções da última hora.
if docker ps --format '{{.Names}}' | grep -q '^n8n-a3wy-n8n-1$'; then
  tmp=$(mktemp -d)
  docker cp n8n-a3wy-n8n-1:/home/node/.n8n/database.sqlite "$tmp/db.sqlite" >/dev/null 2>&1
  docker cp n8n-a3wy-n8n-1:/home/node/.n8n/database.sqlite-wal "$tmp/db.sqlite-wal" >/dev/null 2>&1
  n8n=$(python3 - "$tmp/db.sqlite" "$PAT" <<'PY'
import sqlite3, sys, re
c = sqlite3.connect(sys.argv[1]); pat = re.compile(sys.argv[2])
out = []
for wid, name, nodes in c.execute("select id, name, nodes from workflow_entity where active=1"):
    if pat.search(str(nodes)): out.append(f"workflow ATIVO cita o Lovable: {name} ({wid})")
n = c.execute("""select count(*) from execution_entity e join execution_data d on d.executionId=e.id
  where e.startedAt >= datetime('now','-65 minutes')""").fetchall()[0][0]
hit = sum(1 for (d,) in c.execute("""select d.data from execution_entity e join execution_data d on d.executionId=e.id
  where e.startedAt >= datetime('now','-65 minutes')""") if pat.search(str(d)))
if hit: out.append(f"{hit} de {n} execuções do n8n na última hora citam o Lovable")
print("\n".join(out))
PY
)
  rm -rf "$tmp"
  [ -n "$n8n" ] && FOUND+=("n8n: $n8n")
fi

# 3) Para onde o WhatsApp (Evolution) manda as mensagens.
if [ -r /opt/pyr-heartbeat/.env ]; then
  # shellcheck disable=SC1091
  source /opt/pyr-heartbeat/.env
  wh=$(curl -s -m 20 "${EVOLUTION_API_URL%/}/webhook/find/${EVOLUTION_INSTANCE:-plantayraiz}" -H "apikey: ${EVOLUTION_API_KEY}" | grep -Eo "$PAT" | head -1)
  [ -n "$wh" ] && FOUND+=("Webhook do WhatsApp aponta para o Lovable ($wh)")
fi

# 4) Site publicado (bundle principal). Só endereços que geram conexão (banco antigo e APIs do Lovable);
#    nomes de domínio usados para detectar o editor do Lovable não fazem chamada e não contam.
SITE_PAT='shmbwdjuddvquszwkvuq|ai\.gateway\.lovable\.dev|api\.lovable\.dev|connector-gateway\.lovable\.dev'
js=$(curl -s -m 20 https://plantayraiz.com.br/ | grep -o '/assets/index-[^"]*\.js' | head -1)
if [ -n "$js" ] && curl -s -m 30 "https://plantayraiz.com.br$js" | grep -Eq "$SITE_PAT"; then FOUND+=("Site publicado ($js) chama o Lovable"); fi

# 5) Crons do banco oficial.
if [ -r /root/pyr-migration-export/.target.env ]; then
  cr=$(set -a; source /root/pyr-migration-export/.target.env; set +a; psql "$TARGET_DB_URL" -At -c "select string_agg(jobname, ', ') from cron.job where active and command ~* '(shmbwd|lovable)';" 2>/dev/null)
  [ -n "$cr" ] && FOUND+=("Crons ativos citam o Lovable: $cr")
fi

echo "[lovable-watch] $NOW achados=${#FOUND[@]}"
for item in "${FOUND[@]+"${FOUND[@]}"}"; do
  key=$(printf '%s' "$item" | md5sum | cut -c1-12)
  [ -e "$STATE/$key" ] && continue
  touch "$STATE/$key"
  echo "  NOVO: $item"
  /opt/pyr-heartbeat/heartbeat.sh --alert "Vigia do Lovable (48 h): ainda há chamada ao Lovable — $item" >/dev/null 2>&1 || true
done
