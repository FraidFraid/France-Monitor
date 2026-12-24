#!/usr/bin/env python3
"""Alerte sur le Mac (24/12/2026) : lit /api/surveillance toutes les 10 min et affiche une notification quand un incident s'ouvre,
se ferme, ou quand le site ou la surveillance ne répondent plus (deux lectures de suite). Un incident n'est annoncé qu'une fois.
Installation : scripts/mac/install.sh"""
import json
import subprocess
import urllib.request
from pathlib import Path

URL = "https://www.francemonitor.com/api/surveillance"
STATE = Path.home() / "Library/Application Support/FranceMonitor/surveillance.json"


def read(url):
    req = urllib.request.Request(url, headers={"User-Agent": "surveillance-mac/1.0"})
    with urllib.request.urlopen(req, timeout=25) as r:
        return r.read().decode()


def online():
    """Le Mac a-t-il Internet ? Sinon, ne rien conclure sur le site."""
    try:
        return "Success" in read("http://captive.apple.com/hotspot-detect.html")
    except Exception:
        return False


def decide(state, report):
    """(nouvel état, messages). `report` None : site injoignable alors qu'Internet marche."""
    silent = report is None or report.get("status") == "unknown"
    misses = state.get("misses", 0) + 1 if silent else 0
    told = dict(state.get("told", {}))
    messages = []
    if silent:
        if misses == 2:
            messages.append(("Site injoignable" if report is None else "Surveillance arrêtée", "France Monitor ne répond plus." if report is None else "Le serveur ne se contrôle plus depuis plus de 45 minutes."))
        return {"misses": misses, "told": told, "down": state.get("down", False) or misses >= 2}, messages
    if state.get("down"):
        messages.append(("De nouveau en marche", "Le site et sa surveillance répondent."))
    now_open = {i["id"] + i["openedAt"]: i for i in report.get("open", [])}
    for key, i in now_open.items():
        if key not in told:
            messages.append((("Panne : " if i["state"] == "bad" else "À surveiller : ") + i["label"], i["detail"]))
    for key, label in told.items():
        if key not in now_open:
            messages.append(("Réparé : " + label, "Le contrôle est de nouveau bon."))
    return {"misses": 0, "told": {k: i["label"] for k, i in now_open.items()}, "down": False}, messages


def notify(title, text):
    # Textes passés en arguments : jamais interprétés comme du script.
    subprocess.run(["osascript", "-e", "on run a", "-e", 'display notification (item 2 of a) with title "France Monitor" subtitle (item 1 of a)', "-e", "end run", title, text], check=False, timeout=20)


def main():
    try:
        state = json.loads(STATE.read_text())
    except Exception:
        state = {}
    try:
        report = json.loads(read(URL))
    except Exception:
        if not online():
            return
        report = None
    state, messages = decide(state, report)
    if len(messages) > 3:
        messages = [(f"{len(messages)} changements", " · ".join(m[0] for m in messages)[:200])]
    for title, text in messages:
        notify(title, text)
    STATE.parent.mkdir(parents=True, exist_ok=True)
    STATE.write_text(json.dumps(state, ensure_ascii=False))


if __name__ == "__main__":
    main()
