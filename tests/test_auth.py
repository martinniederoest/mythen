from fastapi.testclient import TestClient

from .conftest import client_for, make_user


def test_healthz(clients):
    assert clients["anon"].get("/healthz").json() == {"status": "ok"}


def test_index_served(clients):
    r = clients["anon"].get("/")
    assert r.status_code == 200 and "EA Manager" in r.text
    assert "default-src 'self'" in r.headers["content-security-policy"]


def test_api_requires_login(clients):
    for path in ("/api/me", "/api/data", "/api/excel/export", "/api/excel/template"):
        assert clients["anon"].get(path).status_code == 401


def test_login_wrong_password_and_throttle(clients):
    anon = clients["anon"]
    for _ in range(5):
        assert anon.post("/api/login", json={"username": "editor", "password": "falsch"}).status_code == 401
    r = anon.post("/api/login", json={"username": "editor", "password": "geheim-passwort-1"})
    assert r.status_code == 429


def test_unknown_user(clients):
    assert clients["anon"].post("/api/login", json={"username": "niemand", "password": "x"}).status_code == 401


def test_me_and_logout(clients):
    ed = clients["editor"]
    assert ed.get("/api/me").json()["role"] == "editor"
    assert ed.post("/api/logout").status_code == 200
    assert ed.get("/api/me").status_code == 401


def test_csrf_header_required(clients):
    raw = TestClient(clients["main"].app)
    raw.cookies = clients["editor"].cookies
    r = raw.put("/api/data", json={"version": 1, "data": {}})
    assert r.status_code == 403


def test_must_change_password(env):
    main, auth, db = env
    make_user(db, auth, "neu", "editor", password="einmal-passwort-9", must_change=True)
    c = client_for(main, "neu", "einmal-passwort-9")
    assert c.get("/api/data").status_code == 403
    assert c.post("/api/me/password", json={"current": "einmal-passwort-9", "new": "kurz"}).status_code == 400
    assert c.post("/api/me/password", json={"current": "falsch-falsch", "new": "ein-langes-passwort"}).status_code == 400
    assert c.post("/api/me/password", json={"current": "einmal-passwort-9", "new": "ein-langes-passwort"}).status_code == 200
    assert c.get("/api/data").status_code == 200
    c2 = client_for(main, "neu", "ein-langes-passwort")
    assert c2.get("/api/me").json()["mustChangePassword"] is False


def test_cli_create_admin(env, capsys):
    from app import cli
    assert cli.main(["create-admin", "martin"]) == 0
    out = capsys.readouterr().out
    password = out.split(": ", 1)[1].split()[0]
    main = env[0]
    c = client_for(main, "martin", password)
    assert c.get("/api/me").json() == {**c.get("/api/me").json(), "role": "admin", "mustChangePassword": True}
    assert cli.main(["create-admin", "martin"]) == 1
    assert cli.main(["reset-password", "martin"]) == 0
    assert c.get("/api/me").status_code == 401  # sessions ended
    assert cli.main(["list-users"]) == 0
