"""Storage: tenants (Mandanten), users and memberships, sessions, one EA dataset per tenant, history, audit.

Standard ist SQLite: one file (MYTHEN_DB, default data/mythen.db) keeps everything, so a backup is a copy of that file.
The schema version is kept in PRAGMA user_version; migrate() brings older files up to date.

Mit MYTHEN_DB_BACKEND=postgres (Azure Databricks / Lakebase) liegen dieselben Tabellen in Postgres, siehe app/pg.py.
Der übrige Code merkt davon nichts: tx() liefert in beiden Fällen eine Verbindung mit execute(), lastrowid usw.
"""
from __future__ import annotations

import json
import os
import sqlite3
import threading
import time
from contextlib import contextmanager
from pathlib import Path

from . import model, pg

_lock = threading.Lock()

SCHEMA_VERSION = 2

SCHEMA = """
CREATE TABLE IF NOT EXISTS tenants (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    created_at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    is_superadmin INTEGER NOT NULL DEFAULT 0,
    must_change_password INTEGER NOT NULL DEFAULT 1,
    active INTEGER NOT NULL DEFAULT 1,
    created_at REAL NOT NULL,
    last_login REAL
);
CREATE TABLE IF NOT EXISTS memberships (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('admin', 'editor', 'viewer')),
    PRIMARY KEY (user_id, tenant_id)
);
CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at REAL NOT NULL,
    expires_at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS datasets (
    tenant_id INTEGER PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
    data TEXT NOT NULL,
    version INTEGER NOT NULL,
    updated_at REAL NOT NULL,
    updated_by TEXT
);
CREATE TABLE IF NOT EXISTS dataset_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    ts REAL NOT NULL,
    version INTEGER NOT NULL,
    data TEXT NOT NULL,
    updated_by TEXT,
    replaced_by TEXT,
    action TEXT
);
CREATE INDEX IF NOT EXISTS ix_history_tenant ON dataset_history (tenant_id, id);
CREATE TABLE IF NOT EXISTS audit (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts REAL NOT NULL,
    tenant_id INTEGER,
    username TEXT,
    action TEXT NOT NULL,
    detail TEXT
);
CREATE INDEX IF NOT EXISTS ix_audit_tenant ON audit (tenant_id, id);
CREATE TABLE IF NOT EXISTS scenarios (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    data TEXT NOT NULL,
    base_data TEXT NOT NULL,
    base_version INTEGER NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'offen',
    created_at REAL NOT NULL,
    created_by TEXT,
    updated_at REAL NOT NULL,
    updated_by TEXT
);
CREATE INDEX IF NOT EXISTS ix_scenarios_tenant ON scenarios (tenant_id, id);
"""

MUSTER_TENANT = "Muster AG"
DEFAULT_TENANT = "Standard"


def db_path() -> Path:
    return Path(os.environ.get("MYTHEN_DB", "data/mythen.db"))


def connect() -> sqlite3.Connection:
    path = db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path, timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA journal_mode = WAL")
    return conn


def backend() -> str:
    return "postgres" if pg.enabled() else "sqlite"


@contextmanager
def _pg_tx():
    with pg.pool().connection() as raw:
        conn = pg.Connection(raw)
        try:
            yield conn
            raw.commit()
        except Exception:
            raw.rollback()
            raise


@contextmanager
def tx():
    """One transaction; writes are serialised so the dataset version check cannot race."""
    with _lock:
        if pg.enabled():
            with _pg_tx() as conn:
                yield conn
            return
        conn = connect()
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()


def _tables(conn) -> set[str]:
    return {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}


def _migrate_v1(conn) -> None:
    """Version 1 (single dataset, users.role) -> version 2 (tenants). Old data becomes tenant 'Standard';
    every former admin becomes system admin, every user keeps the old role in 'Standard'."""
    conn.execute("ALTER TABLE users RENAME TO users_v1")
    conn.execute("ALTER TABLE sessions RENAME TO sessions_v1")
    conn.execute("ALTER TABLE dataset_history RENAME TO dataset_history_v1")
    conn.execute("ALTER TABLE audit RENAME TO audit_v1")
    conn.executescript(SCHEMA)
    now = time.time()
    tid = conn.execute("INSERT INTO tenants (name, created_at) VALUES (?, ?)", (DEFAULT_TENANT, now)).lastrowid
    conn.execute(
        "INSERT INTO users (id, username, password_hash, is_superadmin, must_change_password, active, created_at, last_login) "
        "SELECT id, username, password_hash, role = 'admin', must_change_password, active, created_at, last_login FROM users_v1"
    )
    conn.execute("INSERT INTO memberships (user_id, tenant_id, role) SELECT id, ?, role FROM users_v1", (tid,))
    conn.execute(
        "INSERT INTO sessions SELECT token_hash, user_id, created_at, expires_at FROM sessions_v1"
    )
    conn.execute(
        "INSERT INTO datasets (tenant_id, data, version, updated_at, updated_by) "
        "SELECT ?, data, version, updated_at, updated_by FROM dataset WHERE id = 1", (tid,)
    )
    conn.execute(
        "INSERT INTO dataset_history (tenant_id, ts, version, data, updated_by, replaced_by, action) "
        "SELECT ?, ts, version, data, updated_by, replaced_by, action FROM dataset_history_v1", (tid,)
    )
    conn.execute(
        "INSERT INTO audit (ts, tenant_id, username, action, detail) SELECT ts, ?, username, action, detail FROM audit_v1",
        (tid,),
    )
    for old in ("users_v1", "sessions_v1", "dataset", "dataset_history_v1", "audit_v1"):
        conn.execute(f"DROP TABLE {old}")


def _init_postgres() -> None:
    with _lock, pg.pool().connection() as raw:
        pg.ensure_schema(raw)
        fresh = pg.schema_version(raw) == 0
        pg.set_schema_version(raw, SCHEMA_VERSION)
        raw.commit()
    if fresh:
        with tx() as conn:
            if conn.execute("SELECT 1 FROM tenants WHERE name = ?", (MUSTER_TENANT,)).fetchone() is None:
                create_tenant(conn, MUSTER_TENANT, sample=True)


def init() -> None:
    if pg.enabled():
        _init_postgres()
        return
    with tx() as conn:
        version = conn.execute("PRAGMA user_version").fetchone()[0]
        tables = _tables(conn)
        fresh = "users" not in tables
        if not fresh and version < 2 and "dataset" in tables:
            _migrate_v1(conn)
        conn.executescript(SCHEMA)
        conn.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")
        if fresh or version < 2:
            # The sample tenant is created once (new file or upgrade); afterwards it may be deleted for good.
            if conn.execute("SELECT 1 FROM tenants WHERE name = ?", (MUSTER_TENANT,)).fetchone() is None:
                create_tenant(conn, MUSTER_TENANT, sample=True)


def create_tenant(conn, name: str, sample: bool = False) -> int:
    from .sample import sample_dataset

    tid = conn.execute("INSERT INTO tenants (name, created_at) VALUES (?, ?)", (name, time.time())).lastrowid
    data = sample_dataset() if sample else model.empty_dataset()
    conn.execute(
        "INSERT INTO datasets (tenant_id, data, version, updated_at, updated_by) VALUES (?, ?, 1, ?, NULL)",
        (tid, json.dumps(data, ensure_ascii=False), time.time()),
    )
    return tid


def audit(conn, username: str | None, action: str, detail: str = "",
          tenant_id: int | None = None) -> None:
    conn.execute(
        "INSERT INTO audit (ts, tenant_id, username, action, detail) VALUES (?, ?, ?, ?, ?)",
        (time.time(), tenant_id, username, action, detail[:500]),
    )
