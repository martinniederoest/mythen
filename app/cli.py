"""Command line for the operator.

  python -m app.cli create-admin <benutzername>   # new system admin (all tenants) with a one-time password (printed once)
  python -m app.cli reset-password <benutzername> # new one-time password for an existing account
  python -m app.cli list-users
  python -m app.cli backup                        # Sicherung jetzt (backups/mythen-manuell-…db)
  python -m app.cli list-backups
  python -m app.cli restore <datei>               # Sicherung zurückspielen (aktueller Stand wird vorher gesichert)
  python -m app.cli import-sqlite <datei> [zuordnung.txt] [--force]
                                                  # Umzug: SQLite-Sicherung in die laufende Datenbank übernehmen
                                                  # (z. B. Postgres/Lakebase); zuordnung.txt: Zeilen «alt=neu»

In Docker: docker compose exec mythen python -m app.cli create-admin martin
"""
from __future__ import annotations

import sys
import time

from pathlib import Path

from . import auth, backup, db, migrate


def main(argv: list[str]) -> int:
    db.init()
    if len(argv) >= 1 and argv[0] == "list-users":
        with db.tx() as conn:
            for r in conn.execute("SELECT id, username, is_superadmin, active FROM users ORDER BY username"):
                roles = ", ".join(f"{m['name']}={m['role']}" for m in conn.execute(
                    "SELECT t.name, m.role FROM memberships m JOIN tenants t ON t.id = m.tenant_id WHERE m.user_id = ?",
                    (r["id"],)))
                kind = "Systemadmin" if r["is_superadmin"] else "Benutzer"
                print(f"{r['username']:25} {kind:12} {'aktiv' if r['active'] else 'gesperrt':9} {roles}")
        return 0
    if argv[:1] == ["backup"]:
        path = backup.create("manuell", time.strftime("%Y-%m-%d-%H%M%S"))
        print(f"Gesichert: {path}")
        return 0
    if argv[:1] == ["list-backups"]:
        print(f"Ordner: {backup.backup_dir()}")
        for b in backup.list_backups():
            stamp = time.strftime("%d.%m.%Y %H:%M", time.localtime(b["createdAt"]))
            print(f"{b['name']:60} {stamp}  {b['size'] // 1024:>6} KB")
        return 0
    if len(argv) == 2 and argv[0] == "restore":
        try:
            safety = backup.restore(argv[1])
        except ValueError as exc:
            print(exc)
            return 1
        with db.tx() as conn:
            db.audit(conn, "cli", "backup_restored", argv[1])
        print(f"Zurückgespielt: {argv[1]}. Der Stand davor ist gesichert als {safety.name if safety else '-'}.")
        print("Angemeldete Benutzer bitte die Seite neu laden lassen.")
        return 0
    if argv[:1] == ["import-sqlite"] and len(argv) >= 2:
        args = [a for a in argv[1:] if a != "--force"]
        try:
            mapping = migrate.parse_mapping(Path(args[1]).read_text(encoding="utf-8")) if len(args) > 1 else {}
            counts = migrate.import_sqlite(Path(args[0]), mapping, force="--force" in argv, by="cli")
        except (ValueError, PermissionError, OSError) as exc:
            print(exc)
            return 1
        print("Übernommen: " + ", ".join(f"{k} {v}" for k, v in counts.items() if k != "at"))
        return 0
    if len(argv) != 2 or argv[0] not in ("create-admin", "reset-password"):
        print(__doc__)
        return 2
    command, username = argv
    password = auth.generate_password()
    with db.tx() as conn:
        row = conn.execute("SELECT id FROM users WHERE username = ?", (username,)).fetchone()
        if command == "create-admin":
            if row is not None:
                print(f"Benutzer '{username}' gibt es schon. Für ein neues Passwort: reset-password {username}")
                return 1
            conn.execute(
                "INSERT INTO users (username, password_hash, is_superadmin, must_change_password, active, created_at) "
                "VALUES (?, ?, 1, 1, 1, ?)",
                (username, auth.hash_password(password), time.time()),
            )
            db.audit(conn, "cli", "superadmin_created", username)
        else:
            if row is None:
                print(f"Benutzer '{username}' nicht gefunden.")
                return 1
            conn.execute("UPDATE users SET password_hash = ?, must_change_password = 1, active = 1 WHERE id = ?",
                         (auth.hash_password(password), row["id"]))
            auth.delete_user_sessions(conn, row["id"])
            db.audit(conn, "cli", "password_reset", username)
    print(f"Einmalpasswort für '{username}': {password}")
    print("Es muss bei der ersten Anmeldung geändert werden.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
