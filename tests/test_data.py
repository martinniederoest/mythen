def test_viewer_reads_but_cannot_write(clients):
    v = clients["viewer"]
    res = v.get("/api/data").json()
    assert res["version"] == 1 and len(res["data"]["segments"]) == 4
    assert v.put("/api/data", json={"version": 1, "data": res["data"]}).status_code == 403
    files = {"file": ("x.xlsx", b"nope", "application/octet-stream")}
    assert v.post("/api/excel/import", files=files).status_code == 403


def test_editor_saves_and_conflict(clients):
    ed, admin = clients["editor"], clients["admin"]
    data = ed.get("/api/data").json()["data"]
    data["capabilities"].append({"id": "c1", "name": "Finance", "parentId": None, "description": ""})
    r = ed.put("/api/data", json={"version": 1, "data": data})
    assert r.json() == {"version": 2}
    stale = admin.put("/api/data", json={"version": 1, "data": data})
    assert stale.status_code == 409 and "editor" in stale.json()["detail"]
    got = admin.get("/api/data").json()
    assert got["updatedBy"] == "editor" and got["data"]["capabilities"][0]["name"] == "Finance"


def test_invalid_dataset_rejected(clients):
    ed = clients["editor"]
    assert ed.put("/api/data", json={"version": 1, "data": {"capabilities": "x"}}).status_code == 422
    assert ed.put("/api/data", content=b"{not json", headers={"Content-Type": "application/json"}).status_code == 422


def test_history_and_restore(clients):
    ed, admin = clients["editor"], clients["admin"]
    data = ed.get("/api/data").json()["data"]
    data["segments"] = [{"id": "s1", "name": "Nur eins"}]
    ed.put("/api/data", json={"version": 1, "data": data})
    assert clients["editor"].get("/api/history").status_code == 403
    hist = admin.get("/api/history").json()
    assert hist[0]["version"] == 1 and hist[0]["replaced_by"] == "editor"
    assert admin.post(f"/api/history/{hist[0]['id']}/restore").json()["version"] == 3
    assert len(admin.get("/api/data").json()["data"]["segments"]) == 4
    assert admin.post("/api/history/9999/restore").status_code == 404
    actions = [a["action"] for a in admin.get("/api/audit").json()]
    assert "restored" in actions and "data_saved" in actions
