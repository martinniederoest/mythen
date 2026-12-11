import json


def test_viewer_reads_but_cannot_write(clients):
    v, a = clients["viewer"], clients["A"]
    res = v.get(f"/api/t/{a}/data").json()
    assert res["version"] == 1 and res["role"] == "viewer" and len(res["data"]["segments"]) == 4
    assert v.put(f"/api/t/{a}/data", json={"version": 1, "data": res["data"]}).status_code == 403
    files = {"file": ("x.xlsx", b"nope", "application/octet-stream")}
    assert v.post(f"/api/t/{a}/excel/import", files=files).status_code == 403


def test_editor_saves_and_conflict(clients):
    """Gleichzeitiges Arbeiten: ein veralteter Stand wird zusammengeführt statt abgelehnt; unbekannte Stände -> 409."""
    ed, admin, a = clients["editor"], clients["admin"], clients["A"]
    data = ed.get(f"/api/t/{a}/data").json()["data"]
    mine = json.loads(json.dumps(data))
    data["capabilities"].append({"id": "c1", "name": "Finance", "parentId": None, "description": ""})
    assert ed.put(f"/api/t/{a}/data", json={"version": 1, "data": data}).json() == {"version": 2}
    # admin arbeitete noch auf Version 1 und legt etwas anderes an
    mine["capabilities"].append({"id": "c2", "name": "Personal", "parentId": None, "description": ""})
    r = admin.put(f"/api/t/{a}/data", json={"version": 1, "data": mine}).json()
    assert r["merged"] and r["version"] == 3 and r["mergedWith"] == "editor" and r["conflicts"] == []
    got = admin.get(f"/api/t/{a}/data").json()
    assert {c["name"] for c in got["data"]["capabilities"]} == {"Finance", "Personal"}
    assert got["version"] == 3 and got["data"] == r["data"]
    # Stand, den es nie gab (oder der aus dem Verlauf gefallen ist): wie bisher Konflikt
    stale = admin.put(f"/api/t/{a}/data", json={"version": 99, "data": mine})
    assert stale.status_code == 409 and "admin" in stale.json()["detail"]
    assert any(e["action"] == "data_merged" for e in admin.get(f"/api/t/{a}/audit").json())


def test_concurrent_edits_of_the_same_field(clients):
    """Ändern zwei dasselbe Feld, gewinnt der zuletzt Speichernde; der andere Wert wird gemeldet und bleibt im
    Verlauf. Felder verschiedener Personen am selben Objekt bleiben beide erhalten."""
    ed, admin, a = clients["editor"], clients["admin"], clients["A"]
    data = ed.get(f"/api/t/{a}/data").json()["data"]
    data["applications"] = [{"id": "x", "name": "App", "owner": "A", "annualCost": 1}]
    ed.put(f"/api/t/{a}/data", json={"version": 1, "data": data})
    e_data = json.loads(json.dumps(data))
    a_data = json.loads(json.dumps(data))
    e_data["applications"][0].update(owner="Editor", annualCost=5)
    a_data["applications"][0].update(owner="Admin", description="Neu")
    assert ed.put(f"/api/t/{a}/data", json={"version": 2, "data": e_data}).json() == {"version": 3}
    r = admin.put(f"/api/t/{a}/data", json={"version": 2, "data": a_data}).json()
    app = r["data"]["applications"][0]
    assert app == {"id": "x", "name": "App", "owner": "Admin", "annualCost": 5, "description": "Neu"}
    assert r["conflicts"] == [{"collection": "applications", "id": "x", "name": "App", "field": "owner",
                               "kind": "field", "theirs": "Editor", "mine": "Admin",
                               "reason": "Feld im Szenario und im Ist unterschiedlich geändert"}]
    # gelöscht vs. geändert
    e2 = json.loads(json.dumps(r["data"]))
    a2 = json.loads(json.dumps(r["data"]))
    e2["applications"] = []
    a2["applications"][0]["owner"] = "Wieder"
    ed.put(f"/api/t/{a}/data", json={"version": r["version"], "data": e2})
    r2 = admin.put(f"/api/t/{a}/data", json={"version": r["version"], "data": a2}).json()
    assert r2["conflicts"][0]["kind"] == "changed_removed" and r2["data"]["applications"][0]["owner"] == "Wieder"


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
