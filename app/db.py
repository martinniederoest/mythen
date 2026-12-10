"""SQLite storage: users, sessions, the shared EA dataset and an audit log.

One file (MYTHEN_DB, default data/mythen.db) keeps everything, so a backup is a copy of that file.
"""
from __future__ import annotations

import json
import os
import sqlite3
import threading
import time
from contextlib import contextmanager
from pathlib import Path

from .model import empty_dataset

_lock = threading.Lock()

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'editor', 'viewer')),
    must_change_password INTEGER NOT NULL DEFAULT 1,
    active INTEGER NOT NULL DEFAULT 1,
    created_at REAL NOT NULL,
    last_login REAL
);
CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at REAL NOT NULL,
    expires_at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS dataset (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    data TEXT NOT NULL,
    version INTEGER NOT NULL,
    updated_at REAL NOT NULL,
    updated_by TEXT
);
CREATE TABLE IF NOT EXISTS dataset_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts REAL NOT NULL,
    version INTEGER NOT NULL,
    data TEXT NOT NULL,
    updated_by TEXT,
    replaced_by TEXT,
    action TEXT
);
CREATE TABLE IF NOT EXISTS audit (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts REAL NOT NULL,
    username TEXT,
    action TEXT NOT NULL,
    detail TEXT
);
"""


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


@contextmanager
def tx():
    """One transaction; writes are serialised so the dataset version check cannot race."""
    with _lock:
        conn = connect()
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()


def init() -> None:
    with tx() as conn:
        conn.executescript(SCHEMA)
        if conn.execute("SELECT 1 FROM dataset WHERE id = 1").fetchone() is None:
            conn.execute(
                "INSERT INTO dataset (id, data, version, updated_at, updated_by) VALUES (1, ?, 1, ?, NULL)",
                (json.dumps(empty_dataset()), time.time()),
            )


def audit(conn: sqlite3.Connection, username: str | None, action: str, detail: str = "") -> None:
    conn.execute(
        "INSERT INTO audit (ts, username, action, detail) VALUES (?, ?, ?, ?)",
        (time.time(), username, action, detail[:500]),
    )
