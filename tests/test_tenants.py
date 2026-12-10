import json
import sqlite3
import time

from app import model


def test_tenant_isolation(clients):
    a, b = clients["A"], clients["B"]
    ed, badmin = clients["editor"], clients["badmin"]
    # members of A see nothing of B - and unknown/foreign tenants look the same (404)
    for path in (f"/api/t/{b}/data", f"/api/t/{b}/excel/export", f"/api/t/9999/data"):
        assert ed.get(path).status_code == 404
    assert badmin.get(f"/api/t/{a}/users").status_code == 404
    data = ed.get(f"/api/t/{a}/data").json()["data"]
    data["segments"] = [{"id": "s1", "name": "Nur in A"}]
    assert ed.put(f"/api/t/{a}/data", json={"version": 1, "data": data}).status_code == 200
    names_b = [s["name"] for s in badmin.get(f"/api/t/{b}/data").json()["data"]["segments"]]
    assert "Nur in A" not in names_b
    # history and audit are per tenant
    assert badmin.get(f"/api/t/{b}/history").json() == []
    assert all(e["action"] != "data_saved" for e in badmin.get(f"/api/t/{b}/audit").json())
    assert any(e["action"] == "data_saved" for e in clients["admin"].get(f"/api/t/{a}/audit").json())


def test_superadmin_manages_tenants(clients):
    root, admin = clients["root"], clients["admin"]
    assert admin.post("/api/tenants", json={"name": "X AG"}).status_code == 403
    r = root.post("/api/tenants", json={"name": "Neu AG", "sample": True})
    assert r.status_code == 201
    tid = r.json()["id"]
    assert root.post("/api/tenants", json={"name": "neu ag"}).status_code == 409
    assert len(root.get(f"/api/t/{tid}/data").json()["data"]["applications"]) >= 10
    empty = root.post("/api/tenants", json={"name": "Leer AG"}).json()
    assert root.get(f"/api/t/{empty['id']}/data").json()["data"]["applications"] == []
    assert root.patch(f"/api/tenants/{tid}", json={"name": "Umbenannt AG"}).json()["name"] == "Umbenannt AG"
    assert root.patch(f"/api/tenants/{tid}", json={"name": "Firma A"}).status_code == 409
    assert root.patch("/api/tenants/9999", json={"name": "Zzz"}).status_code == 404
    listing = root.get("/api/tenants").json()
    assert {"members", "createdAt"} <= set(listing[0])
    assert [t["name"] for t in admin.get("/api/tenants").json()] == ["Firma A"]
    assert admin.delete(f"/api/tenants/{tid}").status_code == 403
    assert admin.patch(f"/api/tenants/{tid}", json={"name": "Hack"}).status_code == 403


def test_delete_tenant_keeps_all_accounts(clients):
    root, a = clients["root"], clients["A"]
    root.post(f"/api/t/{a}/users", json={"username": "editor", "role": "viewer"})  # 409: already member
    b = clients["B"]
    root.post(f"/api/t/{b}/users", json={"username": "editor", "role": "viewer"})  # editor now in A and B
    assert root.delete(f"/api/tenants/{a}").status_code == 200
    assert root.delete(f"/api/tenants/{a}").status_code == 404
    names = {u["username"] for u in root.get("/api/admin/users").json()}
    assert "admin" in names and "viewer" in names  # only in A -> account stays, without tenant
    assert "editor" in names and "badmin" in names and "root" in names


def test_sample_loads_every_collection_and_value(clients):
    ed, a = clients["editor"], clients["A"]
    assert clients["viewer"].post(f"/api/t/{a}/sample").status_code == 403
    assert ed.post(f"/api/t/{a}/sample").json()["version"] == 2
    data = ed.get(f"/api/t/{a}/data").json()["data"]
    for key in model.COLLECTIONS:
        assert data[key], key
    apps = data["applications"]
    assert {x["lifecycleStatus"] for x in apps} == set(model.LIFECYCLE_STATUSES)
    assert {x["businessCriticality"] for x in apps} == set(model.CRITICALITY_LEVELS)
    assert {x["category"] for x in data["components"]} == set(model.COMPONENT_CATEGORIES)
    assert {x["criticality"] for x in data["vendors"]} == set(model.CRITICALITY_LEVELS)
    assert {x["status"] for x in data["projects"]} == set(model.PROJECT_STATUSES)
    assert {x["strategicValue"] for x in data["projects"]} == set(model.STRATEGIC_VALUES)
    assert {x["riskLevel"] for x in data["projects"]} == set(model.STRATEGIC_VALUES)
    assert {x["severity"] for x in data["riskFindings"]} == set(model.SEVERITY_LEVELS)
    assert {x["status"] for x in data["riskFindings"]} == set(model.RISK_STATUSES)
    assert {x["targetType"] for x in data["riskFindings"]} == set(model.RISK_TARGET_TYPES)
    assert any(c["parentId"] for c in data["capabilities"])
    assert any(x["successorApplicationId"] for x in apps)
    # every attribute of every application is filled at least once
    for attr in apps[0]:
        assert any(x[attr] not in ("", None, [], 0) for x in apps), attr
    for attr in ("planned", "activeFrom", "phaseOutFrom", "retiredFrom"):
        assert any(x["lifecycleDates"][attr] for x in apps), attr
    # TIME quadrants (fit >= 3 counts as high)
    quadrants = {(x["technicalFit"] >= 3, x["businessFit"] >= 3) for x in apps}
    assert len(quadrants) == 4
    # all references point to existing objects
    ids = {k: {i["id"] for i in data[k]} for k in model.COLLECTIONS}
    for x in apps:
        assert set(x["capabilityIds"]) <= ids["capabilities"] and set(x["vendorIds"]) <= ids["vendors"]
        assert set(x["componentIds"]) <= ids["components"] and x["segmentId"] in ids["segments"]
        assert set(x["processIds"]) <= ids["processes"] and set(x["organizationIds"]) <= ids["organizations"]
        assert x["platformId"] is None or x["platformId"] in ids["platforms"]
    # LeanIX-Erweiterung: alle Listenwerte der neuen Bereiche kommen vor
    assert {x["hostingType"] for x in apps} == set(model.HOSTING_TYPES)
    assert {x["type"] for x in data["organizations"]} == set(model.ORGANIZATION_TYPES)
    assert {x["type"] for x in data["processes"]} == set(model.PROCESS_TYPES)
    assert {x["status"] for x in data["objectives"]} == set(model.OBJECTIVE_STATUSES)
    assert {x["classification"] for x in data["dataObjects"]} == set(model.DATA_CLASSIFICATIONS)
    assert {x["personalData"] for x in data["dataObjects"]} == set(model.YES_NO)
    assert {x["technology"] for x in data["interfaces"]} == set(model.INTERFACE_TECHNOLOGIES)
    assert {x["frequency"] for x in data["interfaces"]} == set(model.INTERFACE_FREQUENCIES)
    assert {x["businessCriticality"] for x in data["interfaces"]} == set(model.CRITICALITY_LEVELS)
    assert {x["resolution"] for x in data["components"]} == set(model.TECH_RESOLUTIONS)
    assert {x["lifecycleStatus"] for x in data["platforms"]} <= set(model.LIFECYCLE_STATUSES)
    for key in ("processes", "organizations", "dataObjects", "techCategories"):
        assert any(x["parentId"] for x in data[key]), key
    for x in data["interfaces"]:
        assert x["providerApplicationId"] in ids["applications"] and x["consumerApplicationId"] in ids["applications"]
        assert set(x["dataObjectIds"]) <= ids["dataObjects"] and x["dataObjectIds"]
    for x in data["objectives"]:
        assert set(x["capabilityIds"]) <= ids["capabilities"] and set(x["projectIds"]) <= ids["projects"]
    for x in data["components"]:
        assert x["techCategoryId"] in ids["techCategories"]
    assert all(p.get("budget") for p in data["projects"])
    for key in ("applications", "components", "interfaces", "objectives", "organizations"):
        assert any(x.get("responsible") and x.get("tags") for x in data[key]), key
        assert any(not x.get("responsible") for x in data[key]), key  # Datenqualität hat etwas zu zeigen
    assert any(x.get("comments") for x in apps)
    # Domains: Market, Grid, Corporate, IT; jedes Segment gehört zu einer Domain, jede Domain hat Segmente
    assert {d["name"] for d in data["domains"]} == {"Market", "Grid", "Corporate", "IT"}
    assert all(s["domainId"] in ids["domains"] for s in data["segments"])
    assert {s["domainId"] for s in data["segments"]} == ids["domains"]
    # Zusatzattribute (Prüfung 10.12.2026)
    assert all(c["maturity"] and c["strategicImportance"] for c in data["capabilities"])
    assert {c["strategicImportance"] for c in data["capabilities"]} == set(model.CRITICALITY_LEVELS)
    assert {c["licenseModel"] for c in data["components"]} == set(model.LICENSE_MODELS)
    assert all(c["version"] for c in data["components"])
    assert all(v["contactPerson"] and v["website"] for v in data["vendors"])
    assert all(p["projectManager"] for p in data["projects"]) and any(p["progress"] for p in data["projects"])
    assert {e["status"] for e in data["epics"]} == set(model.PROJECT_STATUSES)
    assert {r["probability"] for r in data["riskFindings"]} == set(model.CRITICALITY_LEVELS)
    assert all(r["mitigation"] and r["dueDate"] for r in data["riskFindings"])
    assert all(s["description"] for s in data["segments"]) and all(z["description"] for z in data["zielbilder"])
    assert all(a["url"].startswith("https://") for a in apps)
    for key in model.COLLECTIONS:
        if key != "zielbilder":
            assert any(x.get("notes") for x in data[key]), key


def test_old_dataset_gets_new_lists(clients):
    """Daten aus Version 1 (ohne die neuen Bereiche) bleiben lesbar und speicherbar."""
    ed, a = clients["editor"], clients["A"]
    old = {"version": 1, **{k: [] for k in ["capabilities", "applications", "projects", "zielbilder", "components",
                                            "vendors", "riskFindings", "segments", "epics"]}}
    assert ed.put(f"/api/t/{a}/data", json={"version": 1, "data": old}).status_code == 200
    data = ed.get(f"/api/t/{a}/data").json()["data"]
    for key in model.COLLECTIONS:
        assert data[key] == [], key


def test_sample_roundtrips_through_excel():
    from app import excel
    from app.sample import sample_dataset
    data = sample_dataset()
    result = excel.parse_workbook(excel.build_workbook(data))
    assert result.errors == []
    for key in model.COLLECTIONS:
        assert result.counts[key] == len(data[key]), key


def test_fresh_database_has_sample_tenant(env):
    main, auth, db = env
    with db.tx() as conn:
        names = [r["name"] for r in conn.execute("SELECT name FROM tenants")]
    assert names == ["Muster AG"]
    db.init()  # idempotent
    with db.tx() as conn:
        assert conn.execute("SELECT COUNT(*) FROM tenants").fetchone()[0] == 1


def test_migration_from_single_tenant(tmp_path, monkeypatch):
    path = tmp_path / "old.db"
    old = sqlite3.connect(path)
    old.executescript("""
        CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE COLLATE NOCASE,
            password_hash TEXT NOT NULL, role TEXT NOT NULL, must_change_password INTEGER NOT NULL DEFAULT 1,
            active INTEGER NOT NULL DEFAULT 1, created_at REAL NOT NULL, last_login REAL);
        CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, created_at REAL NOT NULL,
            expires_at REAL NOT NULL);
        CREATE TABLE dataset (id INTEGER PRIMARY KEY, data TEXT NOT NULL, version INTEGER NOT NULL,
            updated_at REAL NOT NULL, updated_by TEXT);
        CREATE TABLE dataset_history (id INTEGER PRIMARY KEY AUTOINCREMENT, ts REAL NOT NULL, version INTEGER NOT NULL,
            data TEXT NOT NULL, updated_by TEXT, replaced_by TEXT, action TEXT);
        CREATE TABLE audit (id INTEGER PRIMARY KEY AUTOINCREMENT, ts REAL NOT NULL, username TEXT,
            action TEXT NOT NULL, detail TEXT);
    """)
    now = time.time()
    old.execute("INSERT INTO users VALUES (1, 'martin', 'h1', 'admin', 0, 1, ?, NULL)", (now,))
    old.execute("INSERT INTO users VALUES (2, 'lisa', 'h2', 'viewer', 1, 1, ?, NULL)", (now,))
    old.execute("INSERT INTO sessions VALUES ('tok', 1, ?, ?)", (now, now + 100))
    data = model.empty_dataset()
    data["segments"] = [{"id": "s1", "name": "Alt"}]
    old.execute("INSERT INTO dataset VALUES (1, ?, 7, ?, 'martin')", (json.dumps(data), now))
    old.execute("INSERT INTO dataset_history (ts, version, data, updated_by, replaced_by, action) "
                "VALUES (?, 6, '{}', 'martin', 'martin', 'data_saved')", (now,))
    old.execute("INSERT INTO audit (ts, username, action, detail) VALUES (?, 'martin', 'login', '')", (now,))
    old.commit()
    old.close()

    monkeypatch.setenv("MYTHEN_DB", str(path))
    from app import db
    db.init()
    with db.tx() as conn:
        tenants = {r["name"]: r["id"] for r in conn.execute("SELECT * FROM tenants")}
        assert set(tenants) == {"Standard", "Muster AG"}
        std = tenants["Standard"]
        users = {r["username"]: r for r in conn.execute("SELECT * FROM users")}
        assert users["martin"]["is_superadmin"] == 1 and users["lisa"]["is_superadmin"] == 0
        assert users["martin"]["password_hash"] == "h1"
        roles = {r["user_id"]: r["role"] for r in conn.execute("SELECT * FROM memberships WHERE tenant_id = ?", (std,))}
        assert roles == {1: "admin", 2: "viewer"}
        ds = conn.execute("SELECT * FROM datasets WHERE tenant_id = ?", (std,)).fetchone()
        assert ds["version"] == 7 and json.loads(ds["data"])["segments"][0]["name"] == "Alt"
        assert conn.execute("SELECT tenant_id FROM dataset_history").fetchone()[0] == std
        assert conn.execute("SELECT COUNT(*) FROM sessions").fetchone()[0] == 1
        assert conn.execute("SELECT COUNT(*) FROM audit WHERE tenant_id = ?", (std,)).fetchone()[0] == 1
        assert conn.execute("PRAGMA user_version").fetchone()[0] == 2
    db.init()  # second start: nothing changes
    with db.tx() as conn:
        assert conn.execute("SELECT COUNT(*) FROM tenants").fetchone()[0] == 2
