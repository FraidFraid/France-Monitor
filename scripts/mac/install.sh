#!/bin/bash
# Installe l'alerte de surveillance sur ce Mac : copie du script et LaunchAgent toutes les 10 min.
# Retirer : launchctl bootout gui/$(id -u)/fr.fraid.francemonitor-surveillance, puis supprimer le .plist.
set -euo pipefail
DIR="$HOME/Library/Application Support/FranceMonitor"
PLIST="$HOME/Library/LaunchAgents/fr.fraid.francemonitor-surveillance.plist"
mkdir -p "$DIR"
cp "$(dirname "$0")/surveillance_mac.py" "$DIR/surveillance_mac.py"
cat > "$PLIST" <<P
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>fr.fraid.francemonitor-surveillance</string>
  <key>ProgramArguments</key><array><string>$(command -v python3)</string><string>$DIR/surveillance_mac.py</string></array>
  <key>StartInterval</key><integer>600</integer>
  <key>RunAtLoad</key><true/>
  <key>StandardErrorPath</key><string>$DIR/erreurs.log</string>
</dict></plist>
P
launchctl bootout "gui/$(id -u)/fr.fraid.francemonitor-surveillance" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "Alerte installée."
