#!/bin/bash
# Installe PostgreSQL 17 sur la VM et y bascule la base des articles et événements (jusque-là chez Neon, dont le palier gratuit
# suspend la base au-delà de 5 Go de transfert par mois). Restaure la dernière copie complète de /var/backups/francemonitor.
# Tant que la base locale n'est pas remplie et vérifiée, rien ne change pour l'API. L'ancienne configuration est gardée
# (francemonitor.env.avant-postgres). Relancé après la bascule, le script s'arrête sans rien toucher.
# Usage : sudo bash /srv/francemonitor/current/deploy/oracle/install-postgres.sh
set -euo pipefail
umask 077
[ "$(id -u)" -eq 0 ] || { echo "ARRET : à lancer avec sudo"; exit 1; }

ENV_FILE=/etc/francemonitor/francemonitor.env
BACKUP_DIR=/var/backups/francemonitor
CURRENT=/srv/francemonitor/current
DB=francemonitor
ROLE=francemonitor
log() { echo "[install-postgres] $*"; }
as_pg() { (cd / && runuser -u postgres -- "$@"); }

grep -q "sqlFromPool" "$CURRENT/api/_lib/db.js" || { echo "ARRET : la version en ligne ne sait pas parler à PostgreSQL, déployer d'abord"; exit 1; }
if grep -qE '^DATABASE_URL=.*@127\.0\.0\.1' "$ENV_FILE"; then log "bascule déjà faite"; exit 0; fi
DUMP=$(ls -1r "$BACKUP_DIR"/full-*.dump | head -1)
log "copie à restaurer : $DUMP"

if [ ! -x /usr/lib/postgresql/17/bin/postgres ]; then
  apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends postgresql-17
fi
# Réglages sobres : la VM n'a que 3 Go. Écoute locale seulement (5432 n'est ouvert nulle part ailleurs).
cat > /etc/postgresql/17/main/conf.d/francemonitor.conf <<CONF
listen_addresses = '127.0.0.1'
port = 5432
max_connections = 30
shared_buffers = 128MB
work_mem = 8MB
maintenance_work_mem = 64MB
max_wal_size = 512MB
timezone = 'UTC'
CONF
chmod 644 /etc/postgresql/17/main/conf.d/francemonitor.conf
systemctl enable postgresql
systemctl restart postgresql@17-main
as_pg pg_isready -q -t 30

if [ "$(as_pg psql -XAtc "SELECT 1 FROM pg_database WHERE datname = '$DB'")" = 1 ]; then
  echo "ARRET : la base $DB existe déjà sans être utilisée par l'API (essai précédent interrompu). La vérifier avant de continuer."
  exit 1
fi
PASSWORD=$(openssl rand -hex 24)
# Mot de passe par l'entrée standard : jamais sur une ligne de commande (lisible par ps).
as_pg psql -XqAt -v ON_ERROR_STOP=1 <<SQL
DO \$\$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '$ROLE') THEN CREATE ROLE $ROLE LOGIN; END IF; END \$\$;
ALTER ROLE $ROLE PASSWORD '$PASSWORD';
CREATE DATABASE $DB OWNER $ROLE ENCODING 'UTF8' TEMPLATE template0;
SQL

log "restauration"
export PGPASSWORD="$PASSWORD"
pg_restore --no-owner --no-privileges --exit-on-error -h 127.0.0.1 -U "$ROLE" -d "$DB" "$DUMP"
psql -Xq -h 127.0.0.1 -U "$ROLE" -d "$DB" -c 'ANALYZE feeds, news_items, news_events, news_event_log'
ITEMS=$(psql -XAt -h 127.0.0.1 -U "$ROLE" -d "$DB" -c 'SELECT count(*) FROM news_items')
EVENTS=$(psql -XAt -h 127.0.0.1 -U "$ROLE" -d "$DB" -c 'SELECT count(*) FROM news_events')
unset PGPASSWORD
log "$ITEMS articles, $EVENTS événements"
[ "$ITEMS" -gt 1000 ] && [ "$EVENTS" -gt 100 ] || { echo "ARRET : base restaurée trop vide, l'API reste sur l'ancienne"; exit 1; }

log "bascule de l'API"
cp -p "$ENV_FILE" "$ENV_FILE.avant-postgres"
NEW=$(mktemp "$ENV_FILE.XXXXXX")
grep -vE '^DATABASE_URL(_UNPOOLED)?=' "$ENV_FILE" > "$NEW"
printf '\nDATABASE_URL=postgresql://%s:%s@127.0.0.1:5432/%s\n' "$ROLE" "$PASSWORD" "$DB" >> "$NEW"
chown --reference="$ENV_FILE" "$NEW"
chmod --reference="$ENV_FILE" "$NEW"
mv "$NEW" "$ENV_FILE"

install -m 755 -o root -g root "$CURRENT/deploy/oracle/fm-backup-db.sh" /usr/local/bin/fm-backup-db
install -m 644 -o root -g root "$CURRENT/deploy/oracle/systemd/fm-backup-db.service" /etc/systemd/system/fm-backup-db.service
install -m 644 -o root -g root "$CURRENT/deploy/oracle/systemd/fm-backup-db.timer" /etc/systemd/system/fm-backup-db.timer
systemctl daemon-reload
systemctl restart fm-api

ok=
for _ in $(seq 1 30); do
  if curl -sf --max-time 5 'http://127.0.0.1:3000/api/news/history' > /dev/null; then ok=1; break; fi
  sleep 2
done
if [ -z "$ok" ]; then
  log "l'API ne lit pas la nouvelle base : retour à l'ancienne configuration"
  cp -p "$ENV_FILE.avant-postgres" "$ENV_FILE"
  systemctl restart fm-api
  exit 1
fi
log "premier passage d'ingestion et première sauvegarde"
systemctl start fm-ingest-news.service
systemctl start fm-backup-db.service
ls -l "$BACKUP_DIR" | tail -3
free -m | sed -n 1,2p
log "terminé"
