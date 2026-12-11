from fastapi.testclient import TestClient

from .conftest import client_for, make_user


def test_healthz(clients):
    body = clients["anon"].get("/healthz").json()
    assert body["status"] == "ok" and len(body["build"]) == 12


def test_index_served(clients):
    r = clients["anon"].get("/")
    assert r.status_code == 200 and "EA Manager" in r.text
    assert "default-src 'self'" in r.headers["content-security-policy"]


def test_api_requires_login(clients):
    a = clients["A"]
    for path in ("/api/me", "/api/tenants", f"/api/t/{a}/data", f"/api/t/{a}/excel/export", "/api/admin/users"):
        assert clients["anon"].get(path).status_code == 401


def test_login_wrong_password_and_throttle(clients):
    anon = clients["anon"]
    for _ in range(5):
        assert anon.post("/api/login", json={"username": "editor", "password": "falsch"}).status_code == 401
    assert anon.post("/api/login", json={"username": "editor", "password": "geheim-passwort-1"}).status_code == 429


def test_unknown_user(clients):
    assert clients["anon"].post("/api/login", json={"username": "niemand", "password": "x"}).status_code == 401


def test_me_lists_own_tenants(clients):
    me = clients["editor"].get("/api/me").json()
    assert [t["name"] for t in me["tenants"]] == ["Firma A"] and me["tenants"][0]["role"] == "editor"
    assert me["isSuperadmin"] is False
    root = clients["root"].get("/api/me").json()
    assert {t["name"] for t in root["tenants"]} == {"Firma A", "Firma B", "Muster AG"}
    assert all(t["role"] == "admin" for t in root["tenants"])


def test_logout(clients):
    ed = clients["editor"]
    assert ed.post("/api/logout").status_code == 200
    assert ed.get("/api/me").status_code == 401


def test_csrf_header_required(clients):
    raw = TestClient(clients["main"].app)
    raw.cookies = clients["editor"].cookies
    assert raw.put(f"/api/t/{clients['A']}/data", json={"version": 1, "data": {}}).status_code == 403


def test_must_change_password(env):
    main, auth, db = env
    make_user(db, auth, "neu", "editor", 1, password="einmal-passwort-9", must_change=True)
    c = client_for(main, "neu", "einmal-passwort-9")
    assert c.get("/api/t/1/data").status_code == 403
    assert c.post("/api/me/password", json={"current": "einmal-passwort-9", "new": "kurz"}).status_code == 400
    assert c.post("/api/me/password", json={"current": "falsch-falsch", "new": "ein-langes-passwort"}).status_code == 400
    assert c.post("/api/me/password", json={"current": "einmal-passwort-9", "new": "ein-langes-passwort"}).status_code == 200
    assert c.get("/api/t/1/data").status_code == 200
    assert client_for(main, "neu", "ein-langes-passwort").get("/api/me").json()["mustChangePassword"] is False


def test_cli_create_admin(env, capsys):
    from app import cli
    assert cli.main(["create-admin", "martin"]) == 0
    password = capsys.readouterr().out.split(": ", 1)[1].split()[0]
    c = client_for(env[0], "martin", password)
    me = c.get("/api/me").json()
    assert me["isSuperadmin"] and me["mustChangePassword"]
    assert cli.main(["create-admin", "martin"]) == 1
    assert cli.main(["reset-password", "martin"]) == 0
    assert c.get("/api/me").status_code == 401
    assert cli.main(["list-users"]) == 0
    assert cli.main(["reset-password", "niemand"]) == 1
    assert cli.main([]) == 2
