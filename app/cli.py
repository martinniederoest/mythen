"""Command line for the operator.

  python -m app.cli create-admin <benutzername>   # new admin with a one-time password (printed once)
  python -m app.cli reset-password <benutzername> # new one-time password for an existing account
  python -m app.cli list-users

In Docker: docker compose exec mythen python -m app.cli create-admin martin
"""
from __future__ import annotations

import sys
import time

from . import auth, db


def main(argv: list[str]) -> int:
    db.init()
    if len(argv) >= 1 and argv[0] == "list-users":
        with db.tx() as conn:
            for r in conn.execute("SELECT username, role, active FROM users ORDER BY username"):
                print(f"{r['username']:30} {r['role']:8} {'aktiv' if r['active'] else 'gesperrt'}")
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
                "INSERT INTO users (username, password_hash, role, must_change_password, active, created_at) "
                "VALUES (?, ?, 'admin', 1, 1, ?)",
                (username, auth.hash_password(password), time.time()),
            )
            db.audit(conn, "cli", "user_created", f"{username} (admin)")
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
