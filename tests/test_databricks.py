"""Betrieb auf Azure Databricks (Vorbereitung 16.12.2026): Anmeldung über den Databricks-Proxy (Entra-SSO),
Datenübernahme aus einer SQLite-Sicherung, Postgres-Hülle. Die ganze übrige Suite läuft im CI zusätzlich gegen
Postgres (MYTHEN_TEST_PG_DSN), siehe .github/workflows/ci.yml."""
import importlib
import sqlite3
import time

import pytest
from fastapi.testclient import TestClient

from app import pg

from .conftest import PASSWORD, ON_POSTGRES, client_for, make_tenant, make_user

ADMIN = "chefin@firma.ch"


@pytest.fixture()
def sso(env, monkeypatch):
    monkeypatch.setenv("MYTHEN_AUTH", "databricks")
    monkeypatch.setenv("MYTHEN_TRUST_PROXY_HEADERS", "1")
    monkeypatch.setenv("MYTHEN_SYSTEM_ADMINS", f"{ADMIN}, zweite@firma.ch")
    main, auth, db = env
    return main, auth, db


def proxy_client(main, email=None):
    c = TestClient(main.app)
    c.headers["X-Mythen"] = "1"
    if email:
        c.headers["X-Forwarded-Email"] = email
    return c


def test_sso_requires_proxy_identity(sso):
    main, _, _ = sso
    assert proxy_client(main).get("/api/me").status_code == 401
    assert proxy_client(main, "a b@firma.ch").get("/api/me").status_code == 401  # Leerzeichen: kein gültiger Name


def test_sso_creates_account_on_first_visit(sso):
    main, _, db = sso
    me = proxy_client(main, "Neu.Person@Firma.ch").get("/api/me").json()
    assert me["username"] == "neu.person@firma.ch" and me["authMode"] == "databricks"
    assert not me["isSuperadmin"] and not me["mustChangePassword"] and me["tenants"] == []
    # Zweiter Besuch: dasselbe Konto, nicht doppelt
    proxy_client(main, "neu.person@firma.ch").get("/api/me")
    with db.tx() as conn:
        assert conn.execute("SELECT COUNT(*) FROM users WHERE username = ?", ("neu.person@firma.ch",)).fetchone()[0] == 1
        actions = [r["action"] for r in conn.execute("SELECT action FROM audit")]
    assert actions.count("sso_first_login") == 1


def test_sso_system_admins_from_configuration(sso):
    main, _, _ = sso
    boss = proxy_client(main, ADMIN)
    assert boss.get("/api/me").json()["isSuperadmin"] is True
    assert boss.get("/api/admin/users").status_code == 200
    # Preferred-Username als Ersatz, falls die E-Mail fehlt
    c = TestClient(main.app)
    c.headers.update({"X-Mythen": "1", "X-Forwarded-Preferred-Username": "zweite@firma.ch"})
    assert c.get("/api/me").json()["isSuperadmin"] is True


def test_sso_roles_still_come_from_mythen(sso):
    main, auth, db = sso
    tid = make_tenant(db, "Firma S")
    make_user(db, auth, "leser@firma.ch", "viewer", tid)
    reader = proxy_client(main, "leser@firma.ch")
    assert reader.get(f"/api/t/{tid}/data").status_code == 200
    assert reader.post(f"/api/t/{tid}/sample").status_code == 403
    assert proxy_client(main, "fremd@firma.ch").get(f"/api/t/{tid}/data").status_code == 404


def test_sso_switches_off_passwords(sso):
    main, auth, db = sso
    tid = make_tenant(db, "Firma S")
    boss = proxy_client(main, ADMIN)
    assert boss.post("/api/login", json={"username": "x", "password": "y"}).status_code == 400
    assert boss.post("/api/me/password", json={"current": "x", "new": "neues-passwort-123"}).status_code == 400
    created = boss.post("/api/admin/users", json={"username": "Neu@Firma.ch", "tenants": {str(tid): "editor"}}).json()
    assert created["username"] == "neu@firma.ch" and "oneTimePassword" not in created
    assert not created["mustChangePassword"]
    in_tenant = boss.post(f"/api/t/{tid}/users", json={"username": "team@firma.ch", "role": "viewer"}).json()
    assert "oneTimePassword" not in in_tenant
    assert boss.patch(f"/api/admin/users/{created['id']}", json={"resetPassword": True}).status_code == 400
    assert boss.patch(f"/api/t/{tid}/users/{in_tenant['id']}", json={"resetPassword": True}).status_code == 400
    # Gesperrte Konten kommen auch mit gültiger Databricks-Anmeldung nicht hinein
    assert boss.patch(f"/api/admin/users/{created['id']}", json={"active": False}).status_code == 200
    assert proxy_client(main, "neu@firma.ch").get("/api/me").status_code == 403


def test_sso_keeps_csrf_protection(sso):
    main, _, db = sso
    tid = make_tenant(db, "Firma S")
    c = TestClient(main.app)
    c.headers["X-Forwarded-Email"] = ADMIN
    assert c.post(f"/api/t/{tid}/sample").status_code == 403


def test_sso_only_inside_databricks(sso, monkeypatch):
    _, auth, _ = sso
    monkeypatch.delenv("MYTHEN_TRUST_PROXY_HEADERS")
    monkeypatch.delenv("DATABRICKS_APP_NAME", raising=False)
    with pytest.raises(RuntimeError):
        auth.check_sso_environment()
    monkeypatch.setenv("DATABRICKS_APP_NAME", "mythen")
    auth.check_sso_environment()


def test_local_mode_ignores_proxy_headers(clients):
    """Ohne MYTHEN_AUTH=databricks zählt nur die eigene Anmeldung – gefälschte Header nützen nichts."""
    anon = clients["anon"]
    assert anon.get("/api/me", headers={"X-Forwarded-Email": "root"}).status_code == 401
    assert clients["root"].get("/api/me").json()["authMode"] == "local"


# ---------------------------------------------------------------- Datenübernahme

def _source_backup(tmp_path, monkeypatch, main, db, auth):
    """Eine echte Mythen-SQLite-Datei mit Mandant, Konten, Verlauf und Szenario (wie von agadi.ch)."""
    path = tmp_path / "quelle.db"
    for var in ("MYTHEN_DB_BACKEND", "MYTHEN_PG_DSN", "MYTHEN_PG_SCHEMA", "MYTHEN_AUTH"):
        monkeypatch.delenv(var, raising=False)
    monkeypatch.setenv("MYTHEN_DB", str(path))
    db.init()
    tid = make_tenant(db, "Netz AG")
    make_user(db, auth, "martin", superadmin=True)
    make_user(db, auth, "christian", "editor", tid)
    c = client_for(main, "martin")
    data = c.get(f"/api/t/{tid}/data").json()
    data["data"]["applications"] = [{"id": "app-1", "name": "SAP IS-U"}]
    assert c.put(f"/api/t/{tid}/data", json={"version": data["version"], "data": data["data"]}).status_code == 200
    assert c.post(f"/api/t/{tid}/scenarios", json={"name": "Zielbild 2030"}).status_code == 201
    return path, tid


@pytest.fixture()
def source(env, tmp_path, monkeypatch):
    main, auth, db = env
    saved = {k: v for k, v in __import__("os").environ.items() if k.startswith("MYTHEN_")}
    path, tid = _source_backup(tmp_path, monkeypatch, main, db, auth)
    for k, v in saved.items():  # zurück auf die eigentliche Test-Datenbank (SQLite oder Postgres)
        monkeypatch.setenv(k, v)
    auth._fails.clear()
    return path, tid


def test_import_sqlite_into_fresh_installation(sso, source):
    main, _, db = sso
    path, tid = source
    boss = proxy_client(main, ADMIN)
    assert boss.get("/api/me").json()["isSuperadmin"]
    with path.open("rb") as f:
        r = boss.post("/api/admin/import-sqlite", files={"file": ("mythen.db", f)},
                      data={"mapping": "# Konten auf E-Mail umstellen\nmartin=" + ADMIN + "\nChristian = christian@firma.ch"})
    assert r.status_code == 200, r.text
    assert r.json()["users"] == 2 and r.json()["renamed"] == 2
    # Danach gelten Konten und Rollen aus der Sicherung, mit den neuen Namen
    me = proxy_client(main, ADMIN).get("/api/me").json()
    assert me["isSuperadmin"]
    editor = proxy_client(main, "christian@firma.ch")
    tenants = editor.get("/api/me").json()["tenants"]
    assert [t["name"] for t in tenants] == ["Netz AG"] and tenants[0]["role"] == "editor"
    data = editor.get(f"/api/t/{tid}/data").json()
    assert data["data"]["applications"][0]["name"] == "SAP IS-U"
    assert len(editor.get(f"/api/t/{tid}/scenarios").json()["scenarios"]) == 1
    # Neue Einträge bekommen freie IDs (Zähler nach der Übernahme richtig gesetzt)
    assert editor.post(f"/api/t/{tid}/scenarios", json={"name": "Neu"}).status_code == 201
    assert boss.post("/api/tenants", json={"name": "Nach Umzug"}).status_code == 201
    with db.tx() as conn:
        assert conn.execute("SELECT 1 FROM audit WHERE action = 'sqlite_imported'").fetchone()
    # Ein zweites Mal geht nicht mehr: hier sind jetzt echte Daten
    with path.open("rb") as f:
        again = proxy_client(main, ADMIN).post("/api/admin/import-sqlite", files={"file": ("mythen.db", f)})
    assert again.status_code == 409


def test_import_sqlite_rejects_bad_input(sso, source, tmp_path):
    main, _, _ = sso
    path, _ = source
    boss = proxy_client(main, ADMIN)
    with path.open("rb") as f:
        r = boss.post("/api/admin/import-sqlite", files={"file": ("m.db", f)}, data={"mapping": "unbekannt=x@firma.ch"})
    assert r.status_code == 422 and "unbekannt" in r.json()["detail"]
    with path.open("rb") as f:
        r = boss.post("/api/admin/import-sqlite", files={"file": ("m.db", f)},
                      data={"mapping": "martin=a@firma.ch\nchristian=a@firma.ch"})
    assert r.status_code == 422
    junk = tmp_path / "junk.db"
    junk.write_bytes(b"kein sqlite" * 100)
    with junk.open("rb") as f:
        assert boss.post("/api/admin/import-sqlite", files={"file": ("j.db", f)}).status_code == 422
    other = tmp_path / "fremd.db"
    sqlite3.connect(other).execute("CREATE TABLE x (y)")
    with other.open("rb") as f:
        assert boss.post("/api/admin/import-sqlite", files={"file": ("f.db", f)}).status_code == 422
    # Nur Systemadmins
    with path.open("rb") as f:
        assert proxy_client(main, "jemand@firma.ch").post(
            "/api/admin/import-sqlite", files={"file": ("m.db", f)}).status_code == 403


def test_import_sqlite_cli_with_force(env, source, tmp_path, capsys):
    main, auth, db = env
    path, tid = source
    from app import cli
    make_tenant(db, "Schon da")
    with db.tx() as conn:  # Ziel ist nicht mehr unberührt
        conn.execute("UPDATE datasets SET version = 5")
    mapping = tmp_path / "zuordnung.txt"
    mapping.write_text("martin=martin@firma.ch\n", encoding="utf-8")
    assert cli.main(["import-sqlite", str(path), str(mapping)]) == 1
    assert "unberührte" in capsys.readouterr().out
    assert cli.main(["import-sqlite", str(path), str(mapping), "--force"]) == 0
    with db.tx() as conn:
        names = sorted(r["username"] for r in conn.execute("SELECT username FROM users"))
        tenants = [r["name"] for r in conn.execute("SELECT name FROM tenants ORDER BY id")]
    assert names == ["christian", "martin@firma.ch"]
    assert "Schon da" not in tenants and "Netz AG" in tenants


# ---------------------------------------------------------------- Postgres-Hülle (ohne Datenbank prüfbar)

def test_pg_translate_and_row():
    assert pg.translate("SELECT * FROM t WHERE a = ? AND b = ?") == "SELECT * FROM t WHERE a = %s AND b = %s"
    assert pg.translate("SELECT '100%'") == "SELECT '100%%'"
    row = pg.Row(("id", "name"), (7, "Muster"))
    assert row["name"] == "Muster" and row[0] == 7 and dict(row) == {"id": 7, "name": "Muster"}
    with pytest.raises(IndexError):
        row["fehlt"]


def test_pg_schema_name_is_checked(monkeypatch):
    monkeypatch.setenv("MYTHEN_PG_SCHEMA", 'x"; DROP TABLE users; --')
    with pytest.raises(RuntimeError):
        pg.schema_name()
    monkeypatch.setenv("MYTHEN_PG_SCHEMA", "mythen_test")
    assert pg.schema_name() == "mythen_test"


def test_pg_password_sources(monkeypatch):
    monkeypatch.delenv("DATABRICKS_HOST", raising=False)
    monkeypatch.delenv("PGPASSWORD", raising=False)
    monkeypatch.setenv("MYTHEN_PG_DSN", "host=x")
    assert pg._password() is None  # lokal: libpq / ~/.pgpass
    monkeypatch.setenv("PGPASSWORD", "geheim")
    assert pg._password() is None  # libpq liest PGPASSWORD selbst

    class FakeCredential:
        token = "lakebase-token"

    class FakeClient:
        class postgres:  # noqa: N801
            @staticmethod
            def generate_database_credential(endpoint):
                assert endpoint == "projects/mythen/branches/production/endpoints/primary"
                return FakeCredential()

    import sys
    import types
    fake_sdk = types.ModuleType("databricks.sdk")
    fake_sdk.WorkspaceClient = FakeClient
    monkeypatch.setitem(sys.modules, "databricks.sdk", fake_sdk)
    monkeypatch.delenv("PGPASSWORD")
    monkeypatch.setenv("DATABRICKS_HOST", "https://adb-1.azuredatabricks.net")
    monkeypatch.setenv("ENDPOINT_NAME", "projects/mythen/branches/production/endpoints/primary")
    assert pg._password() == "lakebase-token"
