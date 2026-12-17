import importlib
import os
import time
import uuid

import pytest
from fastapi.testclient import TestClient

PASSWORD = "geheim-passwort-1"


# Mit MYTHEN_TEST_PG_DSN (z. B. "host=localhost user=postgres password=postgres dbname=mythen") laufen alle Tests gegen
# Postgres statt SQLite – so prüft das CI den Betrieb auf Azure Databricks / Lakebase. Jeder Test bekommt ein eigenes
# Schema, das danach gelöscht wird.
PG_DSN = os.environ.get("MYTHEN_TEST_PG_DSN", "")
ON_POSTGRES = bool(PG_DSN)
sqlite_only = pytest.mark.skipif(ON_POSTGRES, reason="nur SQLite (Datei-Sicherungen)")


@pytest.fixture()
def env(tmp_path, monkeypatch):
    monkeypatch.setenv("MYTHEN_DB", str(tmp_path / "test.db"))
    monkeypatch.setenv("MYTHEN_COOKIE_SECURE", "false")
    schema = None
    if ON_POSTGRES:
        schema = "t_" + uuid.uuid4().hex[:12]
        monkeypatch.setenv("MYTHEN_DB_BACKEND", "postgres")
        monkeypatch.setenv("MYTHEN_PG_DSN", PG_DSN)
        monkeypatch.setenv("MYTHEN_PG_SCHEMA", schema)
    from app import auth, db, main
    importlib.reload(main)
    auth._fails.clear()
    db.init()
    yield main, auth, db
    if schema:
        from app import pg
        pg.close_pool()
        import psycopg
        with psycopg.connect(PG_DSN, autocommit=True) as conn:
            conn.execute(f'DROP SCHEMA "{schema}" CASCADE')


def make_user(db, auth, username, role=None, tenant_id=None, password=PASSWORD, must_change=False, superadmin=False):
    with db.tx() as conn:
        uid = conn.execute(
            "INSERT INTO users (username, password_hash, is_superadmin, must_change_password, active, created_at) "
            "VALUES (?, ?, ?, ?, 1, ?)",
            (username, auth.hash_password(password), int(superadmin), int(must_change), time.time()),
        ).lastrowid
        if role:
            conn.execute("INSERT INTO memberships (user_id, tenant_id, role) VALUES (?, ?, ?)", (uid, tenant_id, role))
    return uid


def make_tenant(db, name):
    with db.tx() as conn:
        return db.create_tenant(conn, name)


def client_for(main, username=None, password=PASSWORD):
    c = TestClient(main.app)
    c.headers["X-Mythen"] = "1"
    if username:
        r = c.post("/api/login", json={"username": username, "password": password})
        assert r.status_code == 200, r.text
    return c


@pytest.fixture()
def clients(env):
    """Tenant A with admin/editor/viewer, tenant B with its own admin, plus a system admin ('root')."""
    main, auth, db = env
    a = make_tenant(db, "Firma A")
    b = make_tenant(db, "Firma B")
    make_user(db, auth, "root", superadmin=True)
    for name, role in (("admin", "admin"), ("editor", "editor"), ("viewer", "viewer")):
        make_user(db, auth, name, role, a)
    make_user(db, auth, "badmin", "admin", b)
    with client_for(main, "root") as r, client_for(main, "admin") as ad, client_for(main, "editor") as e, \
            client_for(main, "viewer") as v, client_for(main, "badmin") as ba, client_for(main) as anon:
        yield {"root": r, "admin": ad, "editor": e, "viewer": v, "badmin": ba, "anon": anon,
               "main": main, "auth": auth, "db": db, "A": a, "B": b}


# ---------------------------------------------------------------- Endpunkt-Abdeckung
# Jeder Endpunkt der App muss in der Testsuite mindestens einmal aufgerufen werden. Läuft die ganze Suite
# (ohne -k / Einzeldateien), schlägt sie fehl, wenn ein Endpunkt fehlt.
import re as _re

from fastapi.testclient import TestClient as _TC

CALLED: set[tuple[str, str]] = set()
_orig_request = _TC.request


def _recording_request(self, method, url, *args, **kwargs):
    CALLED.add((method.upper(), str(url).split("?")[0].replace("http://testserver", "").replace("https://testserver", "")))
    return _orig_request(self, method, url, *args, **kwargs)


_TC.request = _recording_request


def api_routes():
    from app import main
    out = []
    for r in main.app.routes:
        methods = getattr(r, "methods", None)
        if not methods or not getattr(r, "path", "").startswith(("/api", "/healthz")) and r.path != "/":
            continue
        pattern = "^" + _re.sub(r"\{[^}]+\}", "[^/]+", r.path) + "$"
        for m in methods - {"HEAD", "OPTIONS"}:
            out.append((m, r.path, pattern))
    return out


def pytest_sessionfinish(session, exitstatus):
    cfg = session.config
    if cfg.getoption("keyword") or cfg.getoption("markexpr") or any("::" in a or a.endswith(".py") for a in cfg.args):
        return
    missing = [f"{m} {p}" for m, p, pat in api_routes()
               if not any(cm == m and _re.match(pat, cp) for cm, cp in CALLED)]
    if missing:
        print("\nEndpunkte ohne Test:\n  " + "\n  ".join(missing))
        session.exitstatus = 1
