#!/bin/bash
# Installe (ou met à jour) la surveillance : minuteur fm-surveillance (15 min) et délai de l'historique des carburants. Prérequis :
# l'enregistreur de la note (install-score-recorder.sh) pour son navigateur. Relançable sans effet de bord.
# Usage (depuis le Mac) : ssh -i ~/.ssh/francemonitor_oracle ubuntu@141.145.223.156 'sudo bash /srv/francemonitor/current/deploy/oracle/install-surveillance.sh'
set -euo pipefail
SRC=/srv/francemonitor/current/deploy/oracle/systemd
[ -f /srv/francemonitor/current/scripts/surveillance.mjs ] || { echo "ARRET : release sans scripts/surveillance.mjs, déployer d'abord"; exit 1; }
[ -d /opt/fm-recorder/browsers ] || { echo "ARRET : lancer d'abord install-score-recorder.sh"; exit 1; }
for unit in fm-surveillance.service fm-surveillance.timer fm-fuel-series.service; do
  install -m 644 -o root -g root "$SRC/$unit" "/etc/systemd/system/$unit"
done
systemctl daemon-reload
systemctl enable --now fm-surveillance.timer
systemctl start fm-surveillance.service || true
journalctl -u fm-surveillance.service -n 6 --no-pager | grep -E 'surveillance\]|Error' | tail -3
systemctl list-timers fm-surveillance.timer --no-pager | sed -n 2p
