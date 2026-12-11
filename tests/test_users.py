from .conftest import client_for


def test_only_admins_manage_users(clients):
    a = clients["A"]
    for role in ("editor", "viewer"):
        assert clients[role].get(f"/api/t/{a}/users").status_code == 403
        assert clients[role].post(f"/api/t/{a}/users", json={"username": "x1", "role": "viewer"}).status_code == 403
    for role in ("admin", "editor", "viewer", "badmin"):
        assert clients[role].get("/api/admin/users").status_code == 403


def test_tenant_admin_lifecycle(clients):
    admin, main, a = clients["admin"], clients["main"], clients["A"]
    r = admin.post(f"/api/t/{a}/users", json={"username": "anna", "role": "editor"})
    assert r.status_code == 201
    created = r.json()
    assert created["role"] == "editor" and created["mustChangePassword"] and len(created["oneTimePassword"]) >= 12
    assert admin.post(f"/api/t/{a}/users", json={"username": "ANNA", "role": "editor"}).status_code == 409
    assert admin.post(f"/api/t/{a}/users", json={"username": "badmin", "role": "viewer"}).status_code == 409
    assert admin.post(f"/api/t/{a}/users", json={"username": "bad name", "role": "editor"}).status_code == 422
    assert admin.post(f"/api/t/{a}/users", json={"username": "bob", "role": "chef"}).status_code == 422
    listing = admin.get(f"/api/t/{a}/users").json()
    assert {u["username"] for u in listing if not u.get("systemAdminOnly")} == {"admin", "editor", "viewer", "anna"}

    anna = client_for(main, "anna", created["oneTimePassword"])
    assert anna.get("/api/me").json()["tenants"][0]["role"] == "editor"
    reset = admin.patch(f"/api/t/{a}/users/{created['id']}", json={"resetPassword": True}).json()
    assert anna.get("/api/me").status_code == 401
    client_for(main, "anna", reset["oneTimePassword"])
    assert admin.patch(f"/api/t/{a}/users/{created['id']}", json={"role": "viewer"}).json()["role"] == "viewer"
    assert admin.patch(f"/api/t/{a}/users/{created['id']}", json={"role": "boss"}).status_code == 422
    admin.patch(f"/api/t/{a}/users/{created['id']}", json={"active": False})
    assert anna.post("/api/login", json={"username": "anna", "password": reset["oneTimePassword"]}).status_code == 401
    assert admin.delete(f"/api/t/{a}/users/{created['id']}").status_code == 200
    assert admin.delete(f"/api/t/{a}/users/{created['id']}").status_code == 404
    assert admin.patch(f"/api/t/{a}/users/9999", json={"active": True}).status_code == 404
    anna_acc = next(u for u in clients["root"].get("/api/admin/users").json() if u["username"] == "anna")
    assert anna_acc["tenants"] == []  # removed from the tenant, but the account itself stays


def test_tenant_admin_cannot_touch_other_tenants_users(clients):
    admin, root, a, b = clients["admin"], clients["root"], clients["A"], clients["B"]
    badmin_id = next(u["id"] for u in root.get("/api/admin/users").json() if u["username"] == "badmin")
    assert admin.patch(f"/api/t/{a}/users/{badmin_id}", json={"resetPassword": True}).status_code == 404
    # shared account: member of A (viewer) and B -> admin of A may change the role in A, but not reset or lock
    assert root.post(f"/api/t/{a}/users", json={"username": "badmin", "role": "viewer"}).status_code == 201
    assert admin.patch(f"/api/t/{a}/users/{badmin_id}", json={"role": "editor"}).status_code == 200
    assert admin.patch(f"/api/t/{a}/users/{badmin_id}", json={"resetPassword": True}).status_code == 403
    assert admin.patch(f"/api/t/{a}/users/{badmin_id}", json={"active": False}).status_code == 403
    shared = next(u for u in admin.get(f"/api/t/{a}/users").json() if u["username"] == "badmin")
    assert shared["canManageAccount"] is False
    # removing from A keeps the account (still in B)
    assert admin.delete(f"/api/t/{a}/users/{badmin_id}").status_code == 200
    assert clients["badmin"].get(f"/api/t/{b}/data").status_code == 200
    assert root.post(f"/api/t/{a}/users", json={"username": "root", "role": "viewer"}).status_code == 201
    root_id = next(u["id"] for u in admin.get(f"/api/t/{a}/users").json() if u["username"] == "root")
    assert admin.patch(f"/api/t/{a}/users/{root_id}", json={"resetPassword": True}).status_code == 403


def test_last_admin_and_self_protected(clients):
    admin, a = clients["admin"], clients["A"]
    me = admin.get("/api/me").json()
    assert admin.delete(f"/api/t/{a}/users/{me['id']}").status_code == 400
    assert admin.patch(f"/api/t/{a}/users/{me['id']}", json={"role": "editor"}).status_code == 400
    assert admin.patch(f"/api/t/{a}/users/{me['id']}", json={"active": False}).status_code == 400
    second = admin.post(f"/api/t/{a}/users", json={"username": "admin2", "role": "admin"}).json()
    assert admin.patch(f"/api/t/{a}/users/{second['id']}", json={"role": "editor"}).status_code == 200
    # the only tenant admin cannot be removed by root either? root may (system admin keeps access)
    root = clients["root"]
    assert root.patch(f"/api/t/{a}/users/{me['id']}", json={"role": "editor"}).status_code == 200


def test_last_admin_rule_for_tenant_admins(clients):
    root, a = clients["root"], clients["A"]
    ed_id = next(u["id"] for u in root.get(f"/api/t/{a}/users").json() if u["username"] == "editor")
    admin_id = next(u["id"] for u in root.get(f"/api/t/{a}/users").json() if u["username"] == "admin")
    root.patch(f"/api/t/{a}/users/{ed_id}", json={"role": "admin"})
    editor = clients["editor"]
    assert editor.patch(f"/api/t/{a}/users/{admin_id}", json={"role": "viewer"}).status_code == 200
    root.patch(f"/api/t/{a}/users/{admin_id}", json={"role": "admin"})
    root.patch(f"/api/t/{a}/users/{admin_id}", json={"active": False})
    assert editor.delete(f"/api/t/{a}/users/{admin_id}").status_code == 200  # inactive admin does not count
    assert clients["badmin"].delete(f"/api/t/{clients['B']}/users/{ed_id}").status_code == 404


def test_superadmin_accounts(clients):
    root, main = clients["root"], clients["main"]
    users = root.get("/api/admin/users").json()
    editor = next(u for u in users if u["username"] == "editor")
    assert editor["tenants"][0]["name"] == "Firma A"
    new = root.post("/api/admin/users", json={"username": "chef", "role": "admin"})
    assert new.status_code == 201 and new.json()["isSuperadmin"]
    assert root.post("/api/admin/users", json={"username": "chef", "role": "admin"}).status_code == 409
    assert root.post("/api/admin/users", json={"username": "x2", "role": "viewer"}).status_code == 422
    chef = client_for(main, "chef", new.json()["oneTimePassword"])
    assert chef.get("/api/me").json()["isSuperadmin"]
    me = root.get("/api/me").json()
    assert root.patch(f"/api/admin/users/{me['id']}", json={"isSuperadmin": False}).status_code == 400
    assert root.patch(f"/api/admin/users/{me['id']}", json={"active": False}).status_code == 400
    assert root.delete(f"/api/admin/users/{me['id']}").status_code == 405  # accounts are never deleted
    r = root.patch(f"/api/admin/users/{editor['id']}", json={"resetPassword": True, "isSuperadmin": True})
    assert r.json()["isSuperadmin"] and r.json()["oneTimePassword"]
    root.patch(f"/api/admin/users/{editor['id']}", json={"isSuperadmin": False, "active": False})
    demoted = root.patch(f"/api/admin/users/{new.json()['id']}", json={"isSuperadmin": False}).json()
    assert demoted["username"] == "chef" and not demoted["isSuperadmin"]  # no tenant left, account stays
    assert "chef" in {u["username"] for u in root.get("/api/admin/users").json()}
    assert root.patch("/api/admin/users/9999", json={"active": True}).status_code == 404
    log = root.get("/api/admin/audit").json()
    assert any(e["action"] == "superadmin_created" for e in log)


def test_tenant_user_list_shows_system_admins(clients):
    admin, a = clients["admin"], clients["A"]
    users = admin.get(f"/api/t/{a}/users").json()
    root = next(u for u in users if u["username"] == "root")
    assert root["systemAdminOnly"] and root["isSuperadmin"] and root["role"] is None
    assert root["canManageAccount"] is False and "lastLogin" not in root
    assert admin.patch(f"/api/t/{a}/users/{root['id']}", json={"active": False}).status_code == 404
    assert admin.delete(f"/api/t/{a}/users/{root['id']}").status_code == 404


def test_superadmin_sets_access_per_tenant(clients):
    """Menü «Alle Konten & Zugriff» (11.12.2026): Benutzer je Mandant ein- und ausschliessen."""
    root, a, b, main = clients["root"], clients["A"], clients["B"], clients["main"]
    # neues Konto direkt mit Zugriff auf beide Mandanten
    r = root.post("/api/admin/users", json={"username": "christian", "tenants": {str(a): "admin", str(b): "viewer"}})
    assert r.status_code == 201
    acc = r.json()
    assert not acc["isSuperadmin"] and {t["name"]: t["role"] for t in acc["tenants"]} == {"Firma A": "admin", "Firma B": "viewer"}
    chris = client_for(main, "christian", acc["oneTimePassword"])
    assert {t["name"] for t in chris.get("/api/me").json()["tenants"]} == {"Firma A", "Firma B"}
    # Rolle ändern, entfernen, wieder geben
    uid = acc["id"]
    assert root.put(f"/api/admin/users/{uid}/tenants/{b}", json={"role": "editor"}).json()["tenants"][1]["role"] == "editor"
    assert root.delete(f"/api/admin/users/{uid}/tenants/{b}").json()["tenants"] == [{"id": a, "name": "Firma A", "role": "admin"}]
    assert {t["name"] for t in chris.get("/api/me").json()["tenants"]} == {"Firma A"}
    assert root.delete(f"/api/admin/users/{uid}/tenants/{b}").status_code == 404
    assert root.put(f"/api/admin/users/{uid}/tenants/{b}", json={"role": "viewer"}).status_code == 200
    assert {t["name"] for t in chris.get("/api/me").json()["tenants"]} == {"Firma A", "Firma B"}
    # Fehlerfälle
    assert root.put(f"/api/admin/users/{uid}/tenants/{b}", json={"role": "chef"}).status_code == 422
    assert root.put(f"/api/admin/users/{uid}/tenants/9999", json={"role": "viewer"}).status_code == 404
    assert root.put(f"/api/admin/users/9999/tenants/{a}", json={"role": "viewer"}).status_code == 404
    assert root.post("/api/admin/users", json={"username": "leer"}).status_code == 422
    assert root.post("/api/admin/users", json={"username": "x9", "tenants": {"9999": "viewer"}}).status_code == 404
    assert root.post("/api/admin/users", json={"username": "x9", "tenants": {str(a): "boss"}}).status_code == 422
    assert root.post("/api/admin/users", json={"username": "x9", "systemAdmin": True}).json()["isSuperadmin"]
    # nur Systemadmins
    for who in ("admin", "editor", "viewer", "badmin"):
        assert clients[who].put(f"/api/admin/users/{uid}/tenants/{a}", json={"role": "admin"}).status_code == 403
        assert clients[who].delete(f"/api/admin/users/{uid}/tenants/{a}").status_code == 403
    log = [e["action"] for e in root.get("/api/admin/audit").json()]
    assert "member_added" in log and "user_removed" in log


def test_new_tenant_copies_access(clients):
    root, a = clients["root"], clients["A"]
    r = root.post("/api/tenants", json={"name": "Firma C", "copyAccessFrom": a})
    assert r.status_code == 201 and r.json()["copiedAccess"] == 3
    c = r.json()["id"]
    roles = {u["username"]: u["role"] for u in root.get(f"/api/t/{c}/users").json() if not u.get("systemAdminOnly")}
    assert roles == {"admin": "admin", "editor": "editor", "viewer": "viewer"}
    assert clients["viewer"].get(f"/api/t/{c}/data").status_code == 200
    assert root.post("/api/tenants", json={"name": "Firma D", "copyAccessFrom": 9999}).status_code == 404
    assert root.post("/api/tenants", json={"name": "Firma E"}).json()["copiedAccess"] == 0
