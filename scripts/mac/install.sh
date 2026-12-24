#!/bin/bash
# Installe l'alerte de surveillance sur ce Mac : copie du script et LaunchAgent toutes les 10 min.
# Retirer : launchctl bootout gui/$(id -u)/fr.fraid.francemonitor-surveillance, puis supprimer le .plist.
set -euo pipefail
# /usr/bin/python3 : certificats du système. Le Python de python.org n'en a pas, chaque lecture échouait (24/12/2026).
(cd "$(dirname "$0")" && /usr/bin/python3 -B -c "import surveillance_mac as m; m.read(m.URL)") || { echo "ARRET : ce Mac ne lit pas la surveillance"; exit 1; }
DIR="$HOME/Library/Application Support/FranceMonitor"
PLIST="$HOME/Library/LaunchAgents/fr.fraid.francemonitor-surveillance.plist"
mkdir -p "$DIR"
cp "$(dirname "$0")/surveillance_mac.py" "$DIR/surveillance_mac.py"
cat > "$PLIST" <<P
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>fr.fraid.francemonitor-surveillance</string>
  <key>ProgramArguments</key><array><string>/usr/bin/python3</string><string>$DIR/surveillance_mac.py</string></array>
  <key>StartInterval</key><integer>600</integer>
  <key>RunAtLoad</key><true/>
  <key>StandardErrorPath</key><string>$DIR/erreurs.log</string>
</dict></plist>
P
launchctl bootout "gui/$(id -u)/fr.fraid.francemonitor-surveillance" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "Alerte installée."
