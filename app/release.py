"""Freigabe aus der Testumgebung (Entscheid 11.12.2026): Ein Systemadmin bestätigt in agadi.ch/mythen-test
«Auf Produktion übernehmen». Die App startet dann in GitHub den Ablauf `freigabe.yml`; dieser prüft selbst, ob die
Tests des Pull Requests grün sind und die Testumgebung den aktuellen Stand zeigt, merged und rollt live aus.

Der Token (MYTHEN_RELEASE_TOKEN) darf nur Abläufe im Repo mythen starten (fine-grained, Actions: write) – kein
Merge-Recht, kein Code-Zugriff. Er liegt nur im Container der Testumgebung, nie im echten Mythen.
"""
from __future__ import annotations

import json
import os
import re
import time
import urllib.error
import urllib.request

REPO = os.environ.get("MYTHEN_REPO", "martinniederoest/mythen")
WORKFLOW = "freigabe.yml"
COMMIT_RE = re.compile(r"^[0-9a-f]{40}$")
MIN_INTERVAL_S = 60

_last_dispatch = 0.0


def commit() -> str:
    """Commit, aus dem das laufende Image gebaut wurde (Docker build-arg MYTHEN_COMMIT)."""
    value = os.environ.get("MYTHEN_COMMIT", "").strip()
    return value if COMMIT_RE.match(value) else ""


def _token() -> str:
    return os.environ.get("MYTHEN_RELEASE_TOKEN", "").strip()


def status(env_label: str) -> dict:
    """Ob der Knopf angeboten wird – und wenn nicht, warum (für die Anzeige, ohne Geheimnisse)."""
    reason = ""
    if not env_label:
        reason = "Nur in der Testumgebung."
    elif not commit():
        reason = "Diese Version kennt ihren Commit nicht (lokal gebaut)."
    elif not _token():
        reason = "Freigabe-Token fehlt auf dem Server."
    return {"available": not reason, "reason": reason, "commit": commit(),
            "actionsUrl": f"https://github.com/{REPO}/actions/workflows/{WORKFLOW}"}


def _post(url: str, payload: dict, token: str) -> int:
    req = urllib.request.Request(
        url, data=json.dumps(payload).encode(), method="POST",
        headers={"Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json",
                 "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "mythen-freigabe"},
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as res:
            return res.status
    except urllib.error.HTTPError as err:
        return err.code


def dispatch(username: str, now: float | None = None) -> None:
    """Startet den Freigabe-Ablauf für den laufenden Commit. Fehler als ValueError mit verständlichem Text."""
    global _last_dispatch
    now = time.time() if now is None else now
    if now - _last_dispatch < MIN_INTERVAL_S:
        raise ValueError("Freigabe wurde eben erst gestartet – bitte einen Moment warten.")
    by = re.sub(r"[^\w.@-]", "", username)[:40]
    code = _post(f"https://api.github.com/repos/{REPO}/actions/workflows/{WORKFLOW}/dispatches",
                 {"ref": "main", "inputs": {"commit": commit(), "by": by}}, _token())
    if code != 204:
        raise ValueError(f"GitHub hat die Freigabe abgelehnt (HTTP {code}). Token prüfen.")
    _last_dispatch = now
