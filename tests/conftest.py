import importlib
import time

import pytest
from fastapi.testclient import TestClient

PASSWORD = "geheim-passwort-1"


@pytest.fixture()
def env(tmp_path, monkeypatch):
    monkeypatch.setenv("MYTHEN_DB", str(tmp_path / "test.db"))
    monkeypatch.setenv("MYTHEN_COOKIE_SECURE", "false")
    from app import auth, db, main
    importlib.reload(main)
    auth._fails.clear()
    db.init()
    return main, auth, db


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
