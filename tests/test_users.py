from .conftest import client_for


def test_only_admin_manages_users(clients):
    for role in ("editor", "viewer"):
        assert clients[role].get("/api/users").status_code == 403
        assert clients[role].post("/api/users", json={"username": "x1", "role": "viewer"}).status_code == 403


def test_create_login_reset_lock_delete(clients):
    admin, main = clients["admin"], clients["main"]
    r = admin.post("/api/users", json={"username": "anna", "role": "editor"})
    assert r.status_code == 201
    created = r.json()
    assert created["mustChangePassword"] and len(created["oneTimePassword"]) >= 12
    assert admin.post("/api/users", json={"username": "ANNA", "role": "editor"}).status_code == 409
    assert admin.post("/api/users", json={"username": "bad name", "role": "editor"}).status_code == 422
    assert admin.post("/api/users", json={"username": "bob", "role": "chef"}).status_code == 422

    anna = client_for(main, "anna", created["oneTimePassword"])
    assert anna.get("/api/me").json()["username"] == "anna"

    reset = admin.patch(f"/api/users/{created['id']}", json={"resetPassword": True}).json()
    assert anna.get("/api/me").status_code == 401
    anna = client_for(main, "anna", reset["oneTimePassword"])

    assert admin.patch(f"/api/users/{created['id']}", json={"role": "viewer"}).json()["role"] == "viewer"
    assert admin.patch(f"/api/users/{created['id']}", json={"role": "boss"}).status_code == 422
    admin.patch(f"/api/users/{created['id']}", json={"active": False})
    assert anna.get("/api/me").status_code == 401
    assert anna.post("/api/login", json={"username": "anna", "password": reset["oneTimePassword"]}).status_code == 401

    assert admin.delete(f"/api/users/{created['id']}").status_code == 200
    assert admin.delete(f"/api/users/{created['id']}").status_code == 404
    assert admin.patch("/api/users/9999", json={"active": True}).status_code == 404


def test_last_admin_protected(clients):
    admin = clients["admin"]
    me = admin.get("/api/me").json()
    assert admin.delete(f"/api/users/{me['id']}").status_code == 400
    assert admin.patch(f"/api/users/{me['id']}", json={"role": "editor"}).status_code == 400
    assert admin.patch(f"/api/users/{me['id']}", json={"active": False}).status_code == 400
    second = admin.post("/api/users", json={"username": "admin2", "role": "admin"}).json()
    assert admin.patch(f"/api/users/{second['id']}", json={"role": "editor"}).status_code == 200
