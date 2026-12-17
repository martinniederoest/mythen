"""Betrieb (11.12.2026): neue Version erkennen, fremde Änderungen abfragen, automatische Sicherungen."""
import datetime as dt
import sqlite3

from app import backup, cli

from .conftest import ON_POSTGRES, sqlite_only


def test_state_endpoint_for_open_browsers(clients):
    a, v, ed = clients["A"], clients["viewer"], clients["editor"]
    st = v.get(f"/api/t/{a}/data/state").json()
    assert st["version"] == 1 and st["build"] == clients["main"].BUILD and set(st) == {"version", "updatedAt", "updatedBy", "build"}
    data = ed.get(f"/api/t/{a}/data").json()["data"]
    ed.put(f"/api/t/{a}/data", json={"version": 1, "data": data})
    st = v.get(f"/api/t/{a}/data/state").json()
    assert st["version"] == 2 and st["updatedBy"] == "editor"
    assert clients["badmin"].get(f"/api/t/{a}/data/state").status_code == 404
    assert clients["anon"].get(f"/api/t/{a}/data/state").status_code == 401


def test_build_changes_with_code(env, tmp_path, monkeypatch):
    main = env[0]
    web = tmp_path / "web"
    web.mkdir()
    (web / "a.js").write_text("1")
    monkeypatch.setattr(main, "WEB_DIR", web)
    first = main._build_id()
    (web / "a.js").write_text("2")
    assert main._build_id() != first


@sqlite_only
def test_backup_before_update_daily_weekly_and_pruning(env):
    _, _, db = env
    assert backup.before_start("build1").name.startswith("mythen-vor-update-")
    assert backup.before_start("build1") is None  # gleicher Code: keine neue Sicherung
    assert backup.before_start("build2") is not None
    sunday = dt.datetime(2026, 12, 13, 1, 30, tzinfo=dt.timezone.utc)
    names = [p.name for p in backup.daily(sunday)]
    assert names == ["mythen-taeglich-2026-12-13.db", "mythen-woechentlich-2026-W50.db"]
    assert backup.daily(sunday) == []  # schon gemacht
    assert backup.daily(dt.datetime(2026, 12, 14, 0, 30, tzinfo=dt.timezone.utc)) == []  # vor 01:00 UTC
    for day in range(1, 20):
        backup.daily(dt.datetime(2027, 1, day, 2, tzinfo=dt.timezone.utc))
    kinds = [b["kind"] for b in backup.list_backups()]
    assert kinds.count("taeglich") == backup.KEEP["taeglich"] and kinds.count("vor-update") == 2
    # die Sicherung ist eine vollständige, lesbare Datenbank
    newest = backup.backup_dir() / backup.list_backups()[0]["name"]
    conn = sqlite3.connect(newest)
    assert conn.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
    assert conn.execute("SELECT COUNT(*) FROM tenants").fetchone()[0] >= 1
    conn.close()


@sqlite_only
def test_restore_brings_back_old_state_and_saves_current(clients, capsys):
    a, ed = clients["A"], clients["editor"]
    assert cli.main(["backup"]) == 0
    name = backup.list_backups()[0]["name"]
    data = ed.get(f"/api/t/{a}/data").json()["data"]
    data["domains"] = [{"id": "d1", "name": "Nach der Sicherung"}]
    ed.put(f"/api/t/{a}/data", json={"version": 1, "data": data})
    assert cli.main(["restore", "../mythen.db"]) == 1
    assert cli.main(["restore", "mythen-manuell-gibts-nicht.db"]) == 1
    assert cli.main(["restore", name]) == 0
    # läuft weiter ohne Neustart: alter Stand ist zurück, Anmeldungen bleiben
    got = ed.get(f"/api/t/{a}/data").json()
    assert got["version"] == 1 and all(d["name"] != "Nach der Sicherung" for d in got["data"]["domains"])
    assert any(b["kind"] == "vor-wiederherstellung" for b in backup.list_backups())
    assert cli.main(["list-backups"]) == 0
    assert name in capsys.readouterr().out


def test_backup_endpoints_only_for_system_admins(clients):
    for who in ("admin", "editor", "viewer", "anon"):
        assert clients[who].get("/api/admin/backups").status_code in (401, 403)
        assert clients[who].post("/api/admin/backups").status_code in (401, 403)
    root = clients["root"]
    name = root.post("/api/admin/backups").json()["name"]
    listing = root.get("/api/admin/backups").json()
    if ON_POSTGRES:  # Lakebase sichert selbst
        assert name is None and listing["backups"] == [] and "Lakebase" in listing["managed"]
        return
    assert listing["backups"][0]["name"] == name and listing["backups"][0]["kind"] == "manuell"
    assert set(listing["backups"][0]) == {"name", "kind", "size", "createdAt"}
    assert any(e["action"] == "backup_created" for e in root.get("/api/admin/audit").json())


def test_environment_label_for_test_system(clients, monkeypatch):
    """Testumgebung (agadi.ch/mythen-test): MYTHEN_ENV_LABEL erscheint in /healthz, die App zeigt einen roten Balken."""
    main = clients["main"]
    assert clients["anon"].get("/healthz").json()["environment"] == ""
    monkeypatch.setattr(main, "ENV_LABEL", "TESTUMGEBUNG")
    assert clients["anon"].get("/healthz").json()["environment"] == "TESTUMGEBUNG"


def test_release_from_test_system(clients, monkeypatch):
    """Freigabe-Knopf (11.12.2026): nur Systemadmin, nur in der Testumgebung mit Commit und Token; startet in GitHub
    den Ablauf freigabe.yml für genau den laufenden Commit; kein Token-Wert in Antworten; Drosselung."""
    from app import release
    main, root = clients["main"], clients["root"]
    for who in ("admin", "editor", "viewer", "anon"):
        assert clients[who].get("/api/admin/release").status_code in (401, 403)
        assert clients[who].post("/api/admin/release").status_code in (401, 403)
    # echtes Mythen: kein Knopf
    st = root.get("/api/admin/release").json()
    assert st["available"] is False and "Testumgebung" in st["reason"]
    assert root.post("/api/admin/release").status_code == 409
    monkeypatch.setattr(main, "ENV_LABEL", "TESTUMGEBUNG")
    assert "Commit" in root.get("/api/admin/release").json()["reason"]
    sha = "a" * 40
    monkeypatch.setenv("MYTHEN_COMMIT", sha)
    assert "Token" in root.get("/api/admin/release").json()["reason"]
    monkeypatch.setenv("MYTHEN_RELEASE_TOKEN", "geheim-123")
    st = root.get("/api/admin/release").json()
    assert st["available"] is True and st["commit"] == sha and "geheim" not in str(st)

    calls = []
    monkeypatch.setattr(release, "_last_dispatch", 0.0)
    monkeypatch.setattr(release, "_post", lambda url, payload, token: calls.append((url, payload, token)) or 204)
    res = root.post("/api/admin/release")
    assert res.status_code == 202 and "geheim" not in res.text
    url, payload, token = calls[0]
    assert url.endswith("/repos/martinniederoest/mythen/actions/workflows/freigabe.yml/dispatches")
    assert payload == {"ref": "main", "inputs": {"commit": sha, "by": "root"}} and token == "geheim-123"
    assert root.post("/api/admin/release").status_code == 409  # gleich nochmals: gedrosselt
    assert len(calls) == 1
    assert any(e["action"] == "release_requested" and e["detail"] == sha for e in root.get("/api/admin/audit").json())

    monkeypatch.setattr(release, "_last_dispatch", 0.0)
    monkeypatch.setattr(release, "_post", lambda *a: 401)
    res = root.post("/api/admin/release")
    assert res.status_code == 409 and "401" in res.json()["detail"]
    monkeypatch.setenv("MYTHEN_COMMIT", "nicht-hex; rm -rf /")
    assert root.get("/api/admin/release").json()["available"] is False
