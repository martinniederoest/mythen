"""Vorschläge aus der Marktanalyse (11.12.2026): ADR, KI-Register, Verträge, Regulatorik, Bestätigung,
Referenzmodell Energie, Szenarien, ArchiMate-Export."""
import io
import xml.etree.ElementTree as ET

from openpyxl import load_workbook

from app import archimate, excel, model, reference, scenarios
from app.sample import sample_dataset

NS = {"a": "http://www.opengroup.org/xsd/archimate/3.0/"}
XSI_TYPE = "{http://www.w3.org/2001/XMLSchema-instance}type"


# ---------------------------------------------------------------- Musterdaten und Excel

def test_sample_has_decisions_ai_contracts_and_regulatory_values():
    data = sample_dataset()
    assert {d["status"] for d in data["decisions"]} == set(model.ADR_STATUSES)
    assert [d["code"] for d in data["decisions"]] == [f"ADR-{i}" for i in range(1, len(data["decisions"]) + 1)]
    assert {s["autonomy"] for s in data["aiSystems"]} == set(model.AI_AUTONOMY)
    assert {s["aiActClass"] for s in data["aiSystems"]} == set(model.AI_ACT_CLASSES)
    apps = data["applications"]
    assert {a.get("protectionNeed") for a in apps} >= set(model.PROTECTION_NEEDS)
    assert {a.get("ictLevel") for a in apps} >= set(model.ICT_LEVELS)
    assert {a.get("systemType") for a in apps} >= set(model.SYSTEM_TYPES)
    assert any(a.get("contractEnd") and a.get("noticeMonths") and a.get("licenseCost") for a in apps)
    # bewusste Lücken für die Regulatorik-Lückenliste und unterschiedliche Aktualität
    critical = [a for a in apps if a.get("criticalInfrastructure") == "Ja"]
    assert any(not a.get("emergencyContact") for a in critical) and any("rpoHours" not in a for a in critical)
    assert {bool(a.get("confirmedAt")) for a in apps} == {True, False}
    ids = {a["id"] for a in apps}
    assert all(s["applicationId"] in ids for s in data["aiSystems"] if s["applicationId"])
    dec_ids = {d["id"] for d in data["decisions"]}
    assert any(d["supersededById"] in dec_ids for d in data["decisions"])


def test_excel_roundtrip_new_sheets_and_columns():
    data = sample_dataset()
    data["settings"] = {"requiredFields": {"applications": ["name", "owner"]}}
    wb = load_workbook(io.BytesIO(excel.build_workbook(data)))
    assert {"Architekturentscheide", "KI-Register"} <= set(wb.sheetnames)
    headers = [c.value for c in wb["Applikationen"][1]]
    for h in ("Vertragsende", "Kündigungsfrist (Monate)", "Lizenzkosten pro Jahr", "Schutzniveau IKT-Minimalstandard",
              "RTO (Stunden)", "Notfall-Kontakt", "Bestätigt am", "Bestätigt von"):
        assert h in headers, h
    result = excel.parse_workbook(excel.build_workbook(data))
    assert not result.errors, result.errors
    back = result.data
    assert [d["code"] for d in back["decisions"]] == [d["code"] for d in data["decisions"]]
    assert {s["name"] for s in back["aiSystems"]} == {s["name"] for s in data["aiSystems"]}
    scada = next(a for a in back["applications"] if a["name"] == "GridControl SCADA")
    assert scada["ictLevel"] == "C" and scada["noticeMonths"] == 12 and scada["confirmedAt"] == "2026-11-15"
    # Einstellungen gehören nicht ins Excel, bleiben beim Import aber erhalten
    excel.keep_comments(data, back)
    assert back["settings"] == data["settings"]


def test_excel_numbers_new_decisions():
    data = model.empty_dataset()
    data["decisions"] = [{"id": "d1", "code": "ADR-4", "name": "Alt", "status": "Akzeptiert"}]
    wb = load_workbook(io.BytesIO(excel.build_workbook(data)))
    ws = wb["Architekturentscheide"]
    headers = [c.value for c in ws[1]]
    row = [None] * len(headers)
    row[headers.index("Titel")] = "Neu ohne Nummer"
    ws.append(row)
    buf = io.BytesIO()
    wb.save(buf)
    result = excel.parse_workbook(buf.getvalue())
    assert not result.errors, result.errors
    assert sorted(d["code"] for d in result.data["decisions"]) == ["ADR-4", "ADR-5"]


# ---------------------------------------------------------------- Referenzmodell Energie

def test_reference_model_levels_and_merge():
    caps = reference.energy_capabilities()
    by_id = {c["id"]: c for c in caps}
    roots = [c for c in caps if not c["parentId"]]
    assert len(roots) == len(reference.ENERGY_MODEL) and len(caps) > 80
    for c in caps:  # höchstens 3 Ebenen (L0–L2), Eltern vor Kindern
        depth, cur = 0, c
        while cur["parentId"]:
            cur, depth = by_id[cur["parentId"]], depth + 1
        assert depth <= 2
    data = model.empty_dataset()
    data["capabilities"] = [{"id": "x", "name": "Netzbetrieb", "parentId": None}]
    added = reference.add_energy_model(data)
    assert added == len(caps) - 1
    child = next(c for c in data["capabilities"] if c["name"] == "Netzführung")
    assert child["parentId"] == "x"
    assert reference.add_energy_model(data) == 0


def test_tenant_with_energy_template_and_add_endpoint(clients):
    root, a = clients["root"], clients["A"]
    tid = root.post("/api/tenants", json={"name": "Energie AG", "template": "energie"}).json()["id"]
    data = root.get(f"/api/t/{tid}/data").json()["data"]
    assert len(data["capabilities"]) > 80 and data["applications"] == [] and data["domains"]
    assert root.post("/api/tenants", json={"name": "Falsch AG", "template": "x"}).status_code == 422
    assert clients["viewer"].post(f"/api/t/{a}/reference/energie").status_code == 403
    r = clients["editor"].post(f"/api/t/{a}/reference/energie").json()
    assert r["added"] > 80 and r["version"] == 2
    assert clients["editor"].post(f"/api/t/{a}/reference/energie").json()["added"] == 0
    assert any(e["action"] == "reference_added" for e in clients["admin"].get(f"/api/t/{a}/audit").json())


# ---------------------------------------------------------------- ArchiMate

def test_archimate_export_is_valid_exchange_format():
    xml = archimate.build_exchange(sample_dataset(), "Muster <AG> & Co")
    root = ET.fromstring(xml)
    assert root.tag == "{%s}model" % NS["a"]
    assert root.find("a:name", NS).text == "Muster <AG> & Co"
    elements = root.findall("a:elements/a:element", NS)
    ids = [e.get("identifier") for e in elements]
    types = {e.get(XSI_TYPE) for e in elements}
    assert {"Capability", "ApplicationComponent", "DataObject", "BusinessProcess", "BusinessActor", "Node",
            "SystemSoftware", "WorkPackage", "Goal"} <= types
    rels = root.findall("a:relationships/a:relationship", NS)
    rel_ids = [r.get("identifier") for r in rels]
    every = ids + rel_ids + [p.get("identifier") for p in root.iter("{%s}propertyDefinition" % NS["a"])]
    every += [n.get("identifier") for n in root.iter("{%s}node" % NS["a"])]
    every += [c.get("identifier") for c in root.iter("{%s}connection" % NS["a"])]
    every += [v.get("identifier") for v in root.iter("{%s}view" % NS["a"])]
    assert len(every) == len(set(every)), "Kennungen müssen eindeutig sein"
    assert all(i[0].isalpha() for i in every)
    known = set(ids)
    allowed = {"Composition", "Realization", "Serving", "Flow", "Association"}
    for r in rels:
        assert r.get("source") in known and r.get("target") in known
        assert r.get(XSI_TYPE) in allowed
    flows = [r for r in rels if r.get(XSI_TYPE) == "Flow"]
    assert len(flows) == len(sample_dataset()["interfaces"])
    # Sichten: Knoten verweisen auf Elemente, Verbindungen auf Beziehungen
    views = list(root.iter("{%s}view" % NS["a"]))
    assert views and all(v.find("a:name", NS).text.startswith("Kontext ") for v in views)
    for n in root.iter("{%s}node" % NS["a"]):
        assert n.get("elementRef") in known
    for c in root.iter("{%s}connection" % NS["a"]):
        assert c.get("relationshipRef") in set(rel_ids)
    # Reihenfolge laut Schema: name, documentation, elements, relationships, propertyDefinitions, views
    order = [child.tag.split("}")[1] for child in root]
    assert order == ["name", "documentation", "elements", "relationships", "propertyDefinitions", "views"]


def test_archimate_endpoint(clients):
    a = clients["A"]
    clients["editor"].post(f"/api/t/{a}/sample")
    r = clients["viewer"].get(f"/api/t/{a}/archimate")
    assert r.status_code == 200 and "archimate" in r.headers["content-disposition"]
    ET.fromstring(r.content)
    assert clients["badmin"].get(f"/api/t/{a}/archimate").status_code == 404


# ---------------------------------------------------------------- Szenarien

def _base():
    return {**model.empty_dataset(), "applications": [
        {"id": "a1", "name": "Alpha", "annualCost": 10, "capabilityIds": ["c1"]},
        {"id": "a2", "name": "Beta", "annualCost": 20},
    ], "capabilities": [{"id": "c1", "name": "Cap"}]}


def test_merge_applies_scenario_changes_onto_newer_ist():
    import copy
    base = _base()
    sc = copy.deepcopy(base)
    sc["applications"][0]["annualCost"] = 99          # geändert
    sc["applications"].append({"id": "a3", "name": "Neu"})  # neu
    sc["capabilities"] = []                           # entfernt
    ist = copy.deepcopy(base)
    ist["applications"][1]["annualCost"] = 25         # Ist hat anderes Objekt geändert
    ist["applications"].append({"id": "a4", "name": "Im Ist neu"})
    merged, conflicts = scenarios.merge(base, sc, ist)
    assert conflicts == []
    apps = {a["id"]: a for a in merged["applications"]}
    assert apps["a1"]["annualCost"] == 99 and apps["a2"]["annualCost"] == 25 and {"a3", "a4"} <= set(apps)
    assert merged["capabilities"] == [] and apps["a1"]["capabilityIds"] == []  # Verweis entfernt
    d = scenarios.diff(ist, sc)
    assert {x["id"] for x in d["applications"]["added"]} == {"a3"}
    assert {x["id"] for x in d["applications"]["removed"]} == {"a4"}


def test_merge_reports_conflicts():
    import copy
    base = _base()
    sc = copy.deepcopy(base)
    sc["applications"][0]["annualCost"] = 99
    sc["applications"] = [a for a in sc["applications"] if a["id"] != "a2"]
    ist = copy.deepcopy(base)
    ist["applications"][0]["annualCost"] = 50
    ist["applications"][1]["name"] = "Beta neu"
    merged, conflicts = scenarios.merge(base, sc, ist)
    reasons = {(c["id"], c.get("field")) for c in conflicts}
    assert ("a1", "annualCost") in reasons and ("a2", None) in reasons
    assert next(a for a in merged["applications"] if a["id"] == "a1")["annualCost"] == 99


def test_scenario_lifecycle(clients):
    a, ed, ad, v = clients["A"], clients["editor"], clients["admin"], clients["viewer"]
    ed.post(f"/api/t/{a}/sample")
    assert v.post(f"/api/t/{a}/scenarios", json={"name": "Nein"}).status_code == 403
    s = ed.post(f"/api/t/{a}/scenarios", json={"name": "Cloud 2030", "description": "Variante"}).json()
    sid = s["id"]
    assert s["status"] == "offen" and s["baseVersion"] == 2
    got = v.get(f"/api/t/{a}/scenarios/{sid}/data").json()
    assert got["scenario"]["name"] == "Cloud 2030" and got["data"]["applications"]
    data = got["data"]
    data["applications"][0]["annualCost"] = 1
    data["applications"].append({"id": "neu-1", "name": "Neue Cloud-App"})
    assert v.put(f"/api/t/{a}/scenarios/{sid}/data", json={"version": 1, "data": data}).status_code == 403
    assert ed.put(f"/api/t/{a}/scenarios/{sid}/data", json={"version": 1, "data": data}).json()["version"] == 2
    assert ed.put(f"/api/t/{a}/scenarios/{sid}/data", json={"version": 1, "data": data}).status_code == 409
    # Ist bleibt unverändert
    ist = ed.get(f"/api/t/{a}/data").json()
    assert all(x["id"] != "neu-1" for x in ist["data"]["applications"])
    assert ed.patch(f"/api/t/{a}/scenarios/{sid}", json={"name": "Cloud 2031"}).json()["name"] == "Cloud 2031"
    listing = v.get(f"/api/t/{a}/scenarios").json()
    assert listing["scenarios"][0]["changes"]["applications"] == 2
    cmp = v.get(f"/api/t/{a}/scenarios/{sid}/compare").json()
    assert not cmp["istChanged"] and cmp["conflicts"] == []
    assert [x["name"] for x in cmp["diff"]["applications"]["added"]] == ["Neue Cloud-App"]
    # Ist inzwischen anders geändert -> Konflikt
    ist["data"]["applications"][0]["annualCost"] = 7
    ed.put(f"/api/t/{a}/data", json={"version": ist["version"], "data": ist["data"]})
    assert ed.post(f"/api/t/{a}/scenarios/{sid}/apply", json={}).status_code == 403
    r = ad.post(f"/api/t/{a}/scenarios/{sid}/apply", json={})
    assert r.status_code == 409 and r.json()["conflicts"][0]["field"] == "annualCost"
    r = ad.post(f"/api/t/{a}/scenarios/{sid}/apply", json={"force": True}).json()
    assert r["conflicts"] == 1
    after = ed.get(f"/api/t/{a}/data").json()["data"]
    assert any(x["id"] == "neu-1" for x in after["applications"]) and after["applications"][0]["annualCost"] == 1
    assert ad.post(f"/api/t/{a}/scenarios/{sid}/apply", json={}).status_code == 409
    assert ed.put(f"/api/t/{a}/scenarios/{sid}/data", json={"version": 2, "data": data}).status_code == 409
    actions = [e["action"] for e in ad.get(f"/api/t/{a}/audit").json()]
    assert "scenario_created" in actions and "scenario_applied" in actions
    # anderer Mandant sieht nichts (IDOR), auch nicht über die eigene Mandanten-URL
    b, ba = clients["B"], clients["badmin"]
    for method, path in (("GET", f"/api/t/{a}/scenarios/{sid}/data"), ("GET", f"/api/t/{a}/scenarios/{sid}/compare"),
                         ("DELETE", f"/api/t/{a}/scenarios/{sid}"), ("GET", f"/api/t/{b}/scenarios/{sid}/data"),
                         ("POST", f"/api/t/{b}/scenarios/{sid}/apply"), ("PATCH", f"/api/t/{b}/scenarios/{sid}"),
                         ("PUT", f"/api/t/{b}/scenarios/{sid}/data"), ("DELETE", f"/api/t/{b}/scenarios/{sid}")):
        body = {"version": 1, "data": data} if method == "PUT" else ({"name": "xx"} if method == "PATCH" else None)
        assert ba.request(method, path, json=body).status_code == 404, (method, path)
    assert v.delete(f"/api/t/{a}/scenarios/{sid}").status_code == 403
    assert ed.delete(f"/api/t/{a}/scenarios/{sid}").json() == {"ok": True}
    assert ed.get(f"/api/t/{a}/scenarios/{sid}/data").status_code == 404


def test_scenario_limit_and_validation(clients, monkeypatch):
    a, ed = clients["A"], clients["editor"]
    assert ed.post(f"/api/t/{a}/scenarios", json={"name": "x"}).status_code == 422
    monkeypatch.setattr(scenarios, "MAX_PER_TENANT", 2)
    for i in range(2):
        assert ed.post(f"/api/t/{a}/scenarios", json={"name": f"S{i} test"}).status_code == 201
    assert ed.post(f"/api/t/{a}/scenarios", json={"name": "S3 test"}).status_code == 409
    sid = ed.get(f"/api/t/{a}/scenarios").json()["scenarios"][0]["id"]
    assert ed.put(f"/api/t/{a}/scenarios/{sid}/data", json={"version": 1, "data": {"applications": 5}}).status_code == 422
