import importlib
import time

import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def env(tmp_path, monkeypatch):
    monkeypatch.setenv("MYTHEN_DB", str(tmp_path / "test.db"))
    monkeypatch.setenv("MYTHEN_COOKIE_SECURE", "false")
    from app import auth, db, main
    importlib.reload(main)
    auth._fails.clear()
    db.init()
    return main, auth, db


def make_user(db, auth, username, role, password="geheim-passwort-1", must_change=False):
    with db.tx() as conn:
        conn.execute(
            "INSERT INTO users (username, password_hash, role, must_change_password, active, created_at) "
            "VALUES (?, ?, ?, ?, 1, ?)",
            (username, auth.hash_password(password), role, int(must_change), time.time()),
        )
    return password


def client_for(main, username=None, password="geheim-passwort-1"):
    c = TestClient(main.app)
    c.headers["X-Mythen"] = "1"
    if username:
        r = c.post("/api/login", json={"username": username, "password": password})
        assert r.status_code == 200, r.text
    return c


@pytest.fixture()
def clients(env):
    main, auth, db = env
    for name, role in (("admin", "admin"), ("editor", "editor"), ("viewer", "viewer")):
        make_user(db, auth, name, role)
    with client_for(main, "admin") as a, client_for(main, "editor") as e, client_for(main, "viewer") as v, client_for(main) as anon:
        yield {"admin": a, "editor": e, "viewer": v, "anon": anon, "main": main, "auth": auth, "db": db}
