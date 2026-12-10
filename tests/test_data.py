def test_viewer_reads_but_cannot_write(clients):
    v, a = clients["viewer"], clients["A"]
    res = v.get(f"/api/t/{a}/data").json()
    assert res["version"] == 1 and res["role"] == "viewer" and len(res["data"]["segments"]) == 4
    assert v.put(f"/api/t/{a}/data", json={"version": 1, "data": res["data"]}).status_code == 403
    files = {"file": ("x.xlsx", b"nope", "application/octet-stream")}
    assert v.post(f"/api/t/{a}/excel/import", files=files).status_code == 403


def test_editor_saves_and_conflict(clients):
    ed, admin, a = clients["editor"], clients["admin"], clients["A"]
    data = ed.get(f"/api/t/{a}/data").json()["data"]
    data["capabilities"].append({"id": "c1", "name": "Finance", "parentId": None, "description": ""})
    assert ed.put(f"/api/t/{a}/data", json={"version": 1, "data": data}).json() == {"version": 2}
    stale = admin.put(f"/api/t/{a}/data", json={"version": 1, "data": data})
    assert stale.status_code == 409 and "editor" in stale.json()["detail"]
    got = admin.get(f"/api/t/{a}/data").json()
    assert got["updatedBy"] == "editor" and got["data"]["capabilities"][0]["name"] == "Finance"


def test_invalid_dataset_rejected(clients):
    ed, a = clients["editor"], clients["A"]
    assert ed.put(f"/api/t/{a}/data", json={"version": 1, "data": {"capabilities": "x"}}).status_code == 422
    assert ed.put(f"/api/t/{a}/data", content=b"{not json", headers={"Content-Type": "application/json"}).status_code == 422


def test_history_and_restore(clients):
    ed, admin, a, b = clients["editor"], clients["admin"], clients["A"], clients["B"]
    data = ed.get(f"/api/t/{a}/data").json()["data"]
    data["segments"] = [{"id": "s1", "name": "Nur eins"}]
    ed.put(f"/api/t/{a}/data", json={"version": 1, "data": data})
    assert ed.get(f"/api/t/{a}/history").status_code == 403
    hist = admin.get(f"/api/t/{a}/history").json()
    assert hist[0]["version"] == 1 and hist[0]["replaced_by"] == "editor"
    # a history entry of A cannot be restored through B
    assert clients["badmin"].post(f"/api/t/{b}/history/{hist[0]['id']}/restore").status_code == 404
    assert admin.post(f"/api/t/{a}/history/{hist[0]['id']}/restore").json()["version"] == 3
    assert len(admin.get(f"/api/t/{a}/data").json()["data"]["segments"]) == 4
    actions = [x["action"] for x in admin.get(f"/api/t/{a}/audit").json()]
    assert "restored" in actions and "data_saved" in actions
