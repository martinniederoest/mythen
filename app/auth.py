"""Accounts, passwords and login sessions.

Roles: admin (everything incl. user management), editor (change data, Excel import), viewer (read only).
Sessions are random tokens in an HttpOnly cookie; only their SHA-256 hash is stored.
"""
from __future__ import annotations

import hashlib
import os
import secrets
import string
import time
from collections import defaultdict

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import Depends, HTTPException, Request

from . import db

ROLES = ["admin", "editor", "viewer"]
ROLE_RANK = {"viewer": 0, "editor": 1, "admin": 2}
MIN_PASSWORD_LENGTH = 10
SESSION_DAYS = int(os.environ.get("MYTHEN_SESSION_DAYS", "14"))
COOKIE_NAME = "mythen_session"

# Login throttling: at most MAX_FAILS failed attempts per username and MAX_IP_FAILS per client address within
# WINDOW_S (the address limit stops trying one password against many usernames). The table is bounded so random
# usernames cannot fill the memory.
MAX_FAILS = 5
MAX_IP_FAILS = 20
WINDOW_S = 15 * 60
MAX_TRACKED = 10000
_fails: dict[str, list[float]] = defaultdict(list)

_hasher = PasswordHasher()
# Used to spend the same time on unknown usernames as on wrong passwords.
_DUMMY_HASH = _hasher.hash("mythen-dummy-password")


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password_hash: str, password: str) -> bool:
    try:
        return _hasher.verify(password_hash, password)
    except (VerificationError, InvalidHashError):
        return False


def check_password_rules(password: str) -> str | None:
    if len(password) < MIN_PASSWORD_LENGTH:
        return f"Das Passwort braucht mindestens {MIN_PASSWORD_LENGTH} Zeichen."
    if len(password) > 200:
        return "Das Passwort ist zu lang."
    return None


def generate_password(length: int = 16) -> str:
    alphabet = string.ascii_letters + string.digits
    return "".join(secrets.choice(alphabet) for _ in range(length))


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _recent(key: str) -> int:
    now = time.time()
    if key not in _fails:
        return 0
    _fails[key] = [t for t in _fails[key] if now - t < WINDOW_S]
    if not _fails[key]:
        del _fails[key]
        return 0
    return len(_fails[key])


def is_throttled(username: str, ip: str | None = None) -> bool:
    if _recent(username.lower()) >= MAX_FAILS:
        return True
    return bool(ip) and _recent("ip:" + ip) >= MAX_IP_FAILS


def record_fail(username: str, ip: str | None = None) -> None:
    if len(_fails) >= MAX_TRACKED:
        now = time.time()
        for key in [k for k, v in _fails.items() if not v or now - v[-1] >= WINDOW_S]:
            del _fails[key]
        if len(_fails) >= MAX_TRACKED:
            _fails.pop(next(iter(_fails)))
    _fails[username.lower()].append(time.time())
    if ip:
        _fails["ip:" + ip].append(time.time())


def clear_fails(username: str) -> None:
    _fails.pop(username.lower(), None)


def authenticate(username: str, password: str):
    with db.tx() as conn:
        row = conn.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()
    if row is None or not row["active"]:
        verify_password(_DUMMY_HASH, password)
        return None
    if not verify_password(row["password_hash"], password):
        return None
    return row


def create_session(user_id: int) -> str:
    token = secrets.token_urlsafe(32)
    now = time.time()
    with db.tx() as conn:
        conn.execute("DELETE FROM sessions WHERE expires_at < ?", (now,))
        conn.execute(
            "INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
            (_token_hash(token), user_id, now, now + SESSION_DAYS * 86400),
        )
        conn.execute("UPDATE users SET last_login = ? WHERE id = ?", (now, user_id))
    return token


def delete_session(token: str) -> None:
    with db.tx() as conn:
        conn.execute("DELETE FROM sessions WHERE token_hash = ?", (_token_hash(token),))


def delete_user_sessions(conn, user_id: int, keep_token: str | None = None) -> None:
    if keep_token:
        conn.execute(
            "DELETE FROM sessions WHERE user_id = ? AND token_hash != ?", (user_id, _token_hash(keep_token))
        )
    else:
        conn.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))


def user_for_token(token: str | None):
    if not token:
        return None
    with db.tx() as conn:
        return conn.execute(
            "SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id "
            "WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1",
            (_token_hash(token), time.time()),
        ).fetchone()


# ---------------------------------------------------------------- Anmeldung über Azure Databricks (Entra-SSO)
# Mit MYTHEN_AUTH=databricks meldet der Databricks-Apps-Proxy die Person an (Entra ID, MFA nach Firmenregeln) und
# schickt ihre E-Mail im Header X-Forwarded-Email. Mythen legt das Konto beim ersten Besuch ohne Mandant an; Rollen je
# Mandant vergeben Admins wie gewohnt. MYTHEN_SYSTEM_ADMINS (E-Mails, durch Komma getrennt) werden Systemadmins.
# Eigene Passwörter, Sitzungen und Drosselung sind in diesem Modus aus.
SSO_PASSWORD_HASH = "!sso"  # kein gültiger Argon2-Hash: Passwort-Anmeldung ist damit unmöglich
EMAIL_HEADERS = ("x-forwarded-email", "x-forwarded-preferred-username")


def mode() -> str:
    return "databricks" if os.environ.get("MYTHEN_AUTH", "").strip().lower() == "databricks" else "local"


def sso() -> bool:
    return mode() == "databricks"


def check_sso_environment() -> None:
    """Die Header sind nur vertrauenswürdig, wenn die App ausschliesslich hinter dem Databricks-Proxy läuft."""
    if sso() and not (os.environ.get("DATABRICKS_APP_NAME") or os.environ.get("MYTHEN_TRUST_PROXY_HEADERS") == "1"):
        raise RuntimeError("MYTHEN_AUTH=databricks nur in einer Databricks App (DATABRICKS_APP_NAME fehlt).")


def system_admin_emails() -> set[str]:
    raw = os.environ.get("MYTHEN_SYSTEM_ADMINS", "")
    return {e.strip().lower() for e in raw.replace(";", ",").split(",") if e.strip()}


def _proxy_identity(request: Request) -> str | None:
    for header in EMAIL_HEADERS:
        value = (request.headers.get(header) or "").strip().lower()
        if value and len(value) <= 200 and all(c.isprintable() and not c.isspace() for c in value):
            return value
    return None


def sso_user(request: Request):
    email = _proxy_identity(request)
    if not email:
        raise HTTPException(status_code=401, detail="Keine Anmeldung über Databricks erkannt.")
    admin = email in system_admin_emails()
    now = time.time()
    with db.tx() as conn:
        row = conn.execute("SELECT * FROM users WHERE username = ?", (email,)).fetchone()
        if row is None:
            conn.execute(
                "INSERT INTO users (username, password_hash, is_superadmin, must_change_password, active, created_at, "
                "last_login) VALUES (?, ?, ?, 0, 1, ?, ?)", (email, SSO_PASSWORD_HASH, int(admin), now, now))
            db.audit(conn, email, "sso_first_login", "Systemadmin" if admin else "")
        else:
            if admin and not row["is_superadmin"]:
                conn.execute("UPDATE users SET is_superadmin = 1 WHERE id = ?", (row["id"],))
                db.audit(conn, email, "sso_system_admin", "aus MYTHEN_SYSTEM_ADMINS")
            if row["must_change_password"]:
                conn.execute("UPDATE users SET must_change_password = 0 WHERE id = ?", (row["id"],))
            if not row["last_login"] or now - row["last_login"] > 3600:
                conn.execute("UPDATE users SET last_login = ? WHERE id = ?", (now, row["id"]))
        user = conn.execute("SELECT * FROM users WHERE username = ?", (email,)).fetchone()
    if not user["active"]:
        raise HTTPException(status_code=403, detail="Dieses Konto ist gesperrt.")
    return user


def current_user(request: Request):
    if sso():
        return sso_user(request)
    user = user_for_token(request.cookies.get(COOKIE_NAME))
    if user is None:
        raise HTTPException(status_code=401, detail="Bitte anmelden.")
    return user


def _ready(user):
    if user["must_change_password"]:
        raise HTTPException(status_code=403, detail="Bitte zuerst das Passwort ändern.")
    return user


def require_superadmin(user=Depends(current_user)):
    _ready(user)
    if not user["is_superadmin"]:
        raise HTTPException(status_code=403, detail="Nur für Systemadmins.")
    return user


class TenantAccess:
    """The logged-in user acting in one tenant, with the role they have there."""

    def __init__(self, user, tenant, role: str):
        self.user = user
        self.tenant = tenant
        self.role = role

    @property
    def tenant_id(self) -> int:
        return self.tenant["id"]

    @property
    def username(self) -> str:
        return self.user["username"]


def tenant_role(conn, user, tenant_id: int) -> str | None:
    if user["is_superadmin"]:
        return "admin"
    row = conn.execute("SELECT role FROM memberships WHERE user_id = ? AND tenant_id = ?",
                       (user["id"], tenant_id)).fetchone()
    return row["role"] if row else None


def require(role: str):
    """Dependency for /api/t/{tenant_id}/...: logged in, password changed, member of the tenant with at least
    the given role. Unknown tenants and tenants without membership both answer 404 (no probing of tenant ids)."""

    def dependency(tenant_id: int, user=Depends(current_user)) -> TenantAccess:
        _ready(user)
        with db.tx() as conn:
            tenant = conn.execute("SELECT * FROM tenants WHERE id = ?", (tenant_id,)).fetchone()
            actual = tenant_role(conn, user, tenant_id) if tenant else None
        if tenant is None or actual is None:
            raise HTTPException(status_code=404, detail="Mandant nicht gefunden.")
        if ROLE_RANK[actual] < ROLE_RANK[role]:
            raise HTTPException(status_code=403, detail="Dafür fehlt die Berechtigung.")
        return TenantAccess(user, tenant, actual)

    return dependency


def public_user(row) -> dict:
    return {
        "id": row["id"],
        "username": row["username"],
        "isSuperadmin": bool(row["is_superadmin"]),
        "mustChangePassword": bool(row["must_change_password"]),
        "active": bool(row["active"]),
        "createdAt": row["created_at"],
        "lastLogin": row["last_login"],
        "authMode": mode(),
    }
