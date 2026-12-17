"""Automatische Sicherungen der Datenbank (Betrieb, 11.12.2026).

- jede Nacht (ab 01:00 UTC, also 02:00/03:00 Schweizer Zeit) eine Tagessicherung, 14 Tage aufbewahrt;
  die Sonntagssicherung zusätzlich als Wochensicherung, 8 Wochen aufbewahrt
- vor jedem Update (die App startet mit neuem Code) eine Sicherung «vor-update», die letzten 10 bleiben
- von Hand: `python -m app.cli backup`, Zurückholen: `python -m app.cli restore <datei>`

Gesichert wird mit der SQLite-Backup-Funktion, also auch im laufenden Betrieb vollständig und widerspruchsfrei.
Die Sicherungen liegen neben der Datenbank im Ordner backups/ (Docker: /data/backups im Volume).
"""
from __future__ import annotations

import datetime as dt
import os
import re
import sqlite3
from pathlib import Path

from . import db

KEEP = {"taeglich": 14, "woechentlich": 8, "vor-update": 10, "manuell": 10, "vor-wiederherstellung": 10}
DAILY_HOUR_UTC = 1
NAME = re.compile(r"^mythen-(taeglich|woechentlich|vor-update|manuell|vor-wiederherstellung)-[0-9A-Za-z_.-]+\.db$")


def backup_dir() -> Path:
    path = Path(os.environ.get("MYTHEN_BACKUP_DIR", db.db_path().parent / "backups"))
    path.mkdir(parents=True, exist_ok=True)
    return path


def _copy(src: Path, dst: Path) -> None:
    tmp = dst.with_suffix(".tmp")
    source = sqlite3.connect(src, timeout=30)
    target = sqlite3.connect(tmp)
    try:
        source.backup(target)
    finally:
        target.close()
        source.close()
    tmp.replace(dst)


def create(kind: str, label: str) -> Path | None:
    """Sichert die Datenbank als mythen-<kind>-<label>.db. Ohne Datenbank (frische Installation): nichts.
    Auf Postgres (Lakebase) sichert die Plattform selbst (Point-in-Time-Restore, Branches): hier nichts."""
    if db.backend() != "sqlite":
        return None
    src = db.db_path()
    if not src.exists():
        return None
    dst = backup_dir() / f"mythen-{kind}-{label}.db"
    _copy(src, dst)
    prune(kind)
    return dst


def prune(kind: str) -> None:
    files = sorted(backup_dir().glob(f"mythen-{kind}-*.db"), key=lambda f: f.name)
    for old in files[:-KEEP[kind]] if len(files) > KEEP[kind] else []:
        old.unlink(missing_ok=True)


def list_backups() -> list[dict]:
    if db.backend() != "sqlite":
        return []
    out = []
    for f in backup_dir().glob("mythen-*.db"):
        if not NAME.match(f.name):
            continue
        st = f.stat()
        out.append({"name": f.name, "kind": NAME.match(f.name).group(1), "size": st.st_size, "createdAt": st.st_mtime})
    return sorted(out, key=lambda b: b["createdAt"], reverse=True)


def daily(now: dt.datetime | None = None) -> list[Path]:
    """Tagessicherung, falls heute (UTC) ab DAILY_HOUR_UTC noch keine gemacht wurde; sonntags auch die Wochensicherung."""
    now = now or dt.datetime.now(dt.timezone.utc)
    if now.hour < DAILY_HOUR_UTC:
        return []
    day = now.date().isoformat()
    made = []
    if not (backup_dir() / f"mythen-taeglich-{day}.db").exists():
        p = create("taeglich", day)
        if p:
            made.append(p)
    if now.weekday() == 6:
        week = f"{now.isocalendar().year}-W{now.isocalendar().week:02d}"
        if not (backup_dir() / f"mythen-woechentlich-{week}.db").exists():
            p = create("woechentlich", week)
            if p:
                made.append(p)
    return made


def _stamp() -> str:
    return dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d-%H%M%S")


def before_start(build: str) -> Path | None:
    """Beim Start: Läuft neuer Code als beim letzten Start, zuerst sichern (vor allfälligen Datenbank-Änderungen)."""
    if db.backend() != "sqlite":
        return None
    src = db.db_path()
    if not src.exists():
        return None
    marker = backup_dir() / "letzter-start.txt"
    last = marker.read_text().strip() if marker.exists() else ""
    made = None
    if last != build:
        made = create("vor-update", f"{_stamp()}-{build}")
    marker.write_text(build)
    return made


def restore(name: str) -> Path:
    """Spielt eine Sicherung zurück. Der aktuelle Stand wird vorher selbst gesichert (vor-wiederherstellung)."""
    if db.backend() != "sqlite":
        raise ValueError("Auf Postgres (Lakebase) über Point-in-Time-Restore der Plattform zurückholen.")
    if not NAME.match(name):
        raise ValueError("Unbekannte Sicherung. Namen mit `python -m app.cli list-backups` anzeigen.")
    src = backup_dir() / name
    if not src.exists():
        raise ValueError(f"Sicherung {name} nicht gefunden.")
    check = sqlite3.connect(src)
    try:
        if check.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
            raise ValueError(f"Sicherung {name} ist beschädigt.")
    finally:
        check.close()
    safety = create("vor-wiederherstellung", _stamp())
    with db._lock:
        source = sqlite3.connect(src)
        target = sqlite3.connect(db.db_path(), timeout=30)
        try:
            source.backup(target)
        finally:
            target.close()
            source.close()
    return safety
