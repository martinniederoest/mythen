"""Datenübernahme aus einer SQLite-Sicherung (agadi.ch, PC, Mac mini) in die laufende Datenbank – gedacht für den
Umzug auf Azure Databricks / Lakebase (Vorbereitung 16.12.2026), funktioniert aber auch SQLite -> SQLite.

Übernommen werden Mandanten, Konten (mit Passwort-Hash), Rollen, Datensätze, Verlauf, Protokoll und Szenarien, alle
mit ihren bisherigen IDs. Anmeldesitzungen nicht. Benutzernamen lassen sich dabei umbenennen, z. B. «martin» ->
«martin@firma.ch», damit die Konten zur Anmeldung über Databricks (E-Mail) passen.

Schutz: Die Ziel-Datenbank muss noch unberührt sein (nur Musterdaten, keine Änderungen), ausser force=True (nur über
die Kommandozeile). So kann die Übernahme nie versehentlich echte Daten auf Databricks überschreiben.
"""
from __future__ import annotations

import re
import sqlite3
import time
from pathlib import Path

from . import db, pg

TABLES = ("tenants", "users", "memberships", "datasets", "dataset_history", "audit", "scenarios")
USERNAME_RE = re.compile(r"^[^\s=]{1,200}$")


def parse_mapping(text: str) -> dict[str, str]:
    """Zeilen «alt=neu» (oder «alt;neu», «alt,neu»). Leere Zeilen und # Kommentare werden übersprungen."""
    mapping: dict[str, str] = {}
    for n, line in enumerate((text or "").splitlines(), start=1):
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        parts = re.split(r"\s*[=;,\t]\s*", line, maxsplit=1)
        if len(parts) != 2 or not all(USERNAME_RE.match(p) for p in parts):
            raise ValueError(f"Zeile {n} der Zuordnung ist ungültig (erwartet: alt=neu).")
        old, new = parts[0].lower(), parts[1].strip().lower()
        if old in mapping:
            raise ValueError(f"«{parts[0]}» ist doppelt zugeordnet.")
        mapping[old] = new
    if len(set(mapping.values())) != len(mapping):
        raise ValueError("Zwei Konten würden denselben neuen Namen bekommen.")
    return mapping


def _open_source(path: Path) -> sqlite3.Connection:
    try:
        src = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
        src.row_factory = sqlite3.Row
        if src.execute("PRAGMA quick_check").fetchone()[0] != "ok":
            raise ValueError("Die Sicherung ist beschädigt.")
    except sqlite3.DatabaseError:
        raise ValueError("Das ist keine Mythen-Sicherung (SQLite-Datei).") from None
    version = src.execute("PRAGMA user_version").fetchone()[0]
    tables = {r[0] for r in src.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
    if version != db.SCHEMA_VERSION or not set(TABLES) <= tables:
        src.close()
        raise ValueError(f"Die Sicherung hat nicht das erwartete Format (Version {version}). "
                         "Bitte zuerst mit der aktuellen Mythen-Version öffnen.")
    return src


def target_untouched(conn) -> bool:
    """Noch nichts Eigenes gespeichert: keine Verlaufseinträge, alle Datensätze in Version 1, keine Szenarien."""
    if conn.execute("SELECT 1 FROM dataset_history LIMIT 1").fetchone():
        return False
    if conn.execute("SELECT 1 FROM datasets WHERE version > 1 LIMIT 1").fetchone():
        return False
    return conn.execute("SELECT 1 FROM scenarios LIMIT 1").fetchone() is None


def summary(path: Path) -> dict:
    src = _open_source(path)
    try:
        return {t: src.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0] for t in TABLES}
    finally:
        src.close()


def import_sqlite(path: Path, mapping: dict[str, str] | None = None, *, force: bool = False,
                  by: str = "Kommandozeile") -> dict:
    """Ersetzt den gesamten Inhalt der laufenden Datenbank durch die Sicherung. Gibt die Anzahl je Tabelle zurück."""
    mapping = {k.lower(): v for k, v in (mapping or {}).items()}
    src = _open_source(Path(path))
    try:
        rows = {t: src.execute(f"SELECT * FROM {t} ORDER BY rowid").fetchall() for t in TABLES}
    finally:
        src.close()
    names = [r["username"].lower() for r in rows["users"]]
    unknown = sorted(set(mapping) - set(names))
    if unknown:
        raise ValueError("In der Sicherung gibt es diese Konten nicht: " + ", ".join(unknown))
    renamed = [mapping.get(n, n) for n in names]
    if len(set(renamed)) != len(renamed):
        raise ValueError("Nach dem Umbenennen hätten zwei Konten denselben Namen.")

    counts = {}
    with db.tx() as conn:
        if not force and not target_untouched(conn):
            raise PermissionError("Hier wurden schon Daten erfasst. Die Übernahme ersetzt alles und ist deshalb "
                                  "nur in eine unberührte Installation möglich.")
        for table in ("sessions", *reversed(TABLES)):
            conn.execute(f"DELETE FROM {table}")
        for table in TABLES:
            for r in rows[table]:
                values = dict(r)
                if table == "users":
                    values["username"] = mapping.get(values["username"].lower(), values["username"])
                cols = list(values)
                conn.execute(f"INSERT INTO {table} ({', '.join(cols)}) VALUES ({', '.join('?' for _ in cols)})",
                             tuple(values[c] for c in cols))
            counts[table] = len(rows[table])
        if db.backend() == "postgres":
            pg.reset_sequences(conn._conn)
        db.audit(conn, by, "sqlite_imported",
                 ", ".join(f"{t} {n}" for t, n in counts.items()) + (f", {len(mapping)} umbenannt" if mapping else ""))
    counts["renamed"] = len(mapping)
    counts["at"] = time.time()
    return counts
