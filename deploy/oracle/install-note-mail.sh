#!/bin/bash
# Installe (ou met à jour) l'envoi de la note de 7 h par mail : minuteur fm-note-mail (07:10, 07:40 et 08:40, heure de Paris).
# À relancer après un déploiement qui change ses unités systemd ; sans effet de bord sinon. N'envoie rien à l'installation.
# Usage (depuis le Mac) : ssh -i ~/.ssh/francemonitor_oracle ubuntu@141.145.223.156 'sudo bash /srv/francemonitor/current/deploy/oracle/install-note-mail.sh'
set -euo pipefail
SRC=/srv/francemonitor/current/deploy/oracle/systemd
[ -f /srv/francemonitor/current/scripts/send-note-mail.mjs ] || { echo "ARRET : release sans scripts/send-note-mail.mjs, déployer d'abord"; exit 1; }

install -d -m 700 -o fm -g fm /var/lib/francemonitor/data/anticipation/mail
install -m 644 -o root -g root "$SRC/fm-note-mail.service" /etc/systemd/system/fm-note-mail.service
install -m 644 -o root -g root "$SRC/fm-note-mail.timer" /etc/systemd/system/fm-note-mail.timer
systemctl daemon-reload
systemctl enable --now fm-note-mail.timer
systemctl list-timers fm-note-mail.timer --no-pager | sed -n 2p
