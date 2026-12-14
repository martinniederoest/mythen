import io

from openpyxl import load_workbook

from app import excel, model

XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def upload(client, content, apply=False, tenant=1):
    files = {"file": ("daten.xlsx", content, XLSX)}
    return client.post(f"/api/t/{tenant}/excel/import{'?apply=true' if apply else ''}", files=files)


def demo_dataset():
    return {
        "version": 1,
        "segments": [{"id": "s1", "name": "Market Operations"}],
        "capabilities": [
            {"id": "c1", "name": "Finance", "parentId": None, "description": "Geld"},
            {"id": "c2", "name": "Billing", "parentId": "c1", "description": ""},
        ],
        "components": [{"id": "k1", "name": "Oracle DB 11g", "category": "Database", "eolDate": "2024-12-31",
                        "eosDate": "", "riskNotes": "alt"}],
        "vendors": [{"id": "v1", "name": "Acme", "criticality": "High", "qualityRating": 3,
                     "contractEnd": "2027-12-31", "annualCost": 120000}],
        "applications": [
            {"id": "a1", "name": "CRM", "description": "", "owner": "Sales IT", "lifecycleStatus": "PhaseOut",
             "lifecycleDates": {"planned": "2022-01-01", "activeFrom": "2022-06-01", "phaseOutFrom": "", "retiredFrom": ""},
             "capabilityIds": ["c1", "c2"], "businessCriticality": "High", "technicalFit": 2, "businessFit": 4,
             "annualCost": 1800.5, "successorApplicationId": "a2", "vendorIds": ["v1"], "componentIds": ["k1"],
             "segmentId": "s1"},
            {"id": "a2", "name": "CRM Next", "description": "neu", "owner": "", "lifecycleStatus": "Plan",
             "lifecycleDates": {"planned": "", "activeFrom": "", "phaseOutFrom": "", "retiredFrom": ""},
             "capabilityIds": [], "businessCriticality": "Low", "technicalFit": "", "businessFit": "",
             "annualCost": 0, "successorApplicationId": None, "vendorIds": [], "componentIds": [], "segmentId": None},
        ],
        "projects": [{"id": "p1", "name": "Ablösung", "description": "", "status": "Active", "startDate": "2026-01-01",
                      "endDate": "2027-06-30", "capabilityIds": ["c2"], "applicationIds": ["a1", "a2"],
                      "strategicValue": "High", "riskLevel": "Medium"}],
        "epics": [{"id": "e1", "name": "Modernisierung", "description": "", "startDate": "", "endDate": "",
                   "capabilityIds": ["c1"], "applicationIds": ["a2"], "projectIds": ["p1"]}],
        "riskFindings": [{"id": "r1", "title": "Oracle alt", "severity": "High", "description": "",
                          "targetType": "component", "targetId": "k1", "status": "Open"}],
        "zielbilder": [{"id": "z1", "name": "Zielbild 2027", "targetDate": "2027-12-31", "description": "Ziel",
                        "entries": [{"id": "ze1", "capabilityId": "c2", "applicationId": "a2", "note": "x"}]},
                       {"id": "z2", "name": "Leer", "targetDate": "", "description": "", "entries": []}],
    }


def strip_zielbild_ids(data):
    for z in data["zielbilder"]:
        z.pop("id")
        for e in z["entries"]:
            e.pop("id")
    return data


def assert_contains(parsed: dict, original: dict):
    """Every attribute of the original objects survives export -> import (new fields may be added)."""
    for key, items in original.items():
        if key == "version":
            continue
        got = {i["id"]: i for i in parsed[key]} if key != "zielbilder" else None
        if got is None:
            continue
        assert len(parsed[key]) == len(items), key
        for item in items:
            for attr, value in item.items():
                if attr == "comments":
                    continue
                assert got[item["id"]].get(attr) == value, (key, item.get("name"), attr)


def test_roundtrip_keeps_everything():
    data = demo_dataset()
    result = excel.parse_workbook(excel.build_workbook(data))
    assert result.errors == []
    assert_contains(result.data, demo_dataset())
    assert strip_zielbild_ids(result.data)["zielbilder"] == strip_zielbild_ids(demo_dataset())["zielbilder"]
    assert result.data["version"] == model.DATA_VERSION == 5
    for key in ("domains", "objectives", "processes", "organizations", "platforms", "interfaces", "dataObjects", "techCategories"):
        assert result.data[key] == []


def test_sample_roundtrip_keeps_every_attribute():
    from app.sample import sample_dataset
    data = sample_dataset()
    result = excel.parse_workbook(excel.build_workbook(data))
    assert result.errors == [] and result.warnings == []
    assert_contains(result.data, data)


def test_tags_and_responsible_columns():
    content = _sheet_with({"Applikationen": [{"Name": "App X", "Tags": "Cloud; Kern; Cloud",
                                              "Verantwortlich": "Anna", "Betriebsart": "saas"}]})
    result = excel.parse_workbook(content)
    assert result.errors == []
    app = result.data["applications"][0]
    assert app["tags"] == ["Cloud", "Kern"] and app["responsible"] == "Anna" and app["hostingType"] == "SaaS"


def test_interface_needs_both_applications_and_no_self_loop():
    content = _sheet_with({
        "Applikationen": [{"Name": "A"}, {"Name": "B"}],
        "Schnittstellen": [{"Name": "ok", "Liefernde Applikation": "A", "Beziehende Applikation": "B"},
                           {"Name": "selbst", "Liefernde Applikation": "A", "Beziehende Applikation": "A"},
                           {"Name": "halb", "Liefernde Applikation": "A"}],
    })
    errors = " | ".join(excel.parse_workbook(content).errors)
    assert "verbindet eine Applikation mit sich selbst" in errors
    assert "'Beziehende Applikation' ist leer" in errors


def test_hierarchy_cycle_in_new_sheets():
    content = _sheet_with({"Prozesse": [{"Name": "P1", "Übergeordnet": "P2"}, {"Name": "P2", "Übergeordnet": "P1"}]})
    assert any("Prozesse: Kreis" in e for e in excel.parse_workbook(content).errors)


def test_import_keeps_comments(clients):
    ed, a = clients["editor"], clients["A"]
    data = demo_dataset()
    data["applications"][0]["comments"] = [{"id": "k", "author": "editor", "ts": "2026-12-10T10:00:00Z", "text": "Hallo"}]
    assert ed.put(f"/api/t/{a}/data", json={"version": 1, "data": data}).status_code == 200
    applied = upload(ed, excel.build_workbook(data), apply=True, tenant=a).json()
    assert applied["applied"]
    apps = {x["id"]: x for x in ed.get(f"/api/t/{a}/data").json()["data"]["applications"]}
    assert apps["a1"]["comments"][0]["text"] == "Hallo"


def test_template_has_all_sheets(clients):
    r = clients["viewer"].get(f"/api/t/{clients['A']}/excel/template")
    assert r.status_code == 200 and r.headers["content-type"] == XLSX
    wb = load_workbook(io.BytesIO(r.content))
    for sheet in excel.SHEETS:
        assert sheet.title in wb.sheetnames
    assert "Anleitung" in wb.sheetnames and excel.ZIELBILD_SHEET in wb.sheetnames


def test_template_import_is_empty_but_valid():
    result = excel.parse_workbook(excel.build_workbook(None))
    assert result.errors == []
    assert result.counts["applications"] == 0 and result.counts["segments"] == 4
    # Standard-Domains mit zugeordneten Standard-Segmenten
    assert [d["name"] for d in result.data["domains"]] == ["Market", "Grid", "Corporate", "IT"]
    assert all(s["domainId"] for s in result.data["segments"])


def test_check_then_apply(clients):
    ed = clients["editor"]
    content = excel.build_workbook(demo_dataset())
    check = upload(ed, content, tenant=clients["A"]).json()
    assert check["ok"] and not check["applied"] and check["counts"]["applications"] == 2
    assert ed.get(f"/api/t/{clients['A']}/data").json()["version"] == 1
    applied = upload(ed, content, apply=True, tenant=clients["A"]).json()
    assert applied["applied"] and applied["version"] == 2
    data = ed.get(f"/api/t/{clients['A']}/data").json()["data"]
    assert {a["name"] for a in data["applications"]} == {"CRM", "CRM Next"}
    assert any(a["action"] == "excel_import" for a in clients["admin"].get(f"/api/t/{clients['A']}/audit").json())


def _sheet_with(rows_by_sheet):
    """Workbook from the template with extra rows (header -> value dicts)."""
    wb = load_workbook(io.BytesIO(excel.build_workbook(None)))
    for title, rows in rows_by_sheet.items():
        ws = wb[title]
        headers = [c.value for c in ws[1]]
        for row in rows:
            ws.append([row.get(h, "") for h in headers])
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def test_errors_are_reported_and_nothing_applied(clients):
    content = _sheet_with({
        "Capabilities": [{"Name": "A"}, {"Name": "a"}, {"Name": "B", "Übergeordnete Capability": "Gibts nicht"}],
        "Applikationen": [{"Name": "App", "Lifecycle-Status": "Lebendig", "Technical Fit (1-5)": 9,
                           "Jahreskosten": "viel", "Geplant": "morgen", "Capabilities": "A; Fehlt"},
                          {"Beschreibung": "ohne Namen"}],
        "Risiken": [{"Titel": "R", "Betrifft Typ": "application", "Betrifft": "Unbekannt"}],
        "Zielbilder": [{"Zielbild": "Z", "Capability": "Fehlt"}],
    })
    res = upload(clients["editor"], content, apply=True, tenant=clients["A"]).json()
    assert not res["ok"] and not res["applied"]
    text = "\n".join(res["errors"])
    for needle in ("mehrfach", "Gibts nicht", "Lebendig", "zwischen 1 und 5", "keine Zahl", "kein Datum",
                   "'Fehlt' nicht gefunden", "'Name' ist leer", "Betrifft 'Unbekannt'", "Zielbilder, Zeile 2"):
        assert needle in text, needle
    assert clients["editor"].get(f"/api/t/{clients['A']}/data").json()["version"] == 1


def test_lenient_formats():
    content = _sheet_with({
        "Capabilities": [{"Name": "Finance"}],
        "Applikationen": [{"Name": "App", "Lifecycle-Status": "active", "Geplant": "31.12.2026",
                           "Jahreskosten": "1'200,50", "Capabilities": "finance"}],
    })
    result = excel.parse_workbook(content)
    assert result.errors == []
    app = result.data["applications"][0]
    assert app["lifecycleStatus"] == "Active" and app["lifecycleDates"]["planned"] == "2026-12-31"
    assert app["annualCost"] == 1200.5 and app["capabilityIds"] == [result.data["capabilities"][0]["id"]]


def test_capability_cycle_detected():
    content = _sheet_with({"Capabilities": [{"Name": "A", "Übergeordnete Capability": "B"},
                                            {"Name": "B", "Übergeordnete Capability": "A"}]})
    assert any("Kreis" in e for e in excel.parse_workbook(content).errors)


def test_missing_sheet_warns_and_bad_file(clients):
    from openpyxl import Workbook
    wb = Workbook()
    wb.active.title = "Applikationen"
    wb.active.append(["Name"])
    wb.active.append(["Nur App"])
    buf = io.BytesIO()
    wb.save(buf)
    res = upload(clients["editor"], buf.getvalue(), tenant=clients["A"]).json()
    assert res["ok"] and any("Capabilities" in w for w in res["warnings"])
    bad = upload(clients["editor"], b"kein excel", tenant=clients["A"]).json()
    assert not bad["ok"] and "keine gültige Excel" in bad["errors"][0]


def test_upload_size_limit(clients, monkeypatch):
    monkeypatch.setattr(clients["main"], "MAX_UPLOAD_BYTES", 10)
    assert upload(clients["editor"], b"x" * 100, tenant=clients["A"]).status_code == 413


def test_segment_domain_column():
    content = _sheet_with({
        "Domains": [{"Name": "Grid"}, {"Name": "Market"}],
        "Segmente": [{"Name": "Netz", "Domain": "grid"}, {"Name": "Ohne"}, {"Name": "Falsch", "Domain": "Gibts nicht"}],
    })
    result = excel.parse_workbook(content)
    assert any("Domain 'Gibts nicht' nicht gefunden" in e for e in result.errors)
    content = _sheet_with({"Domains": [{"Name": "Grid"}], "Segmente": [{"Name": "Netz", "Domain": "Grid"}, {"Name": "Ohne"}]})
    result = excel.parse_workbook(content)
    assert result.errors == []
    grid = result.data["domains"][0]["id"]
    assert [(s["name"], s["domainId"]) for s in result.data["segments"]] == [("Netz", grid), ("Ohne", None)]


# ---------------------------------------------------------------- Geschäftsprozesse (3 Ebenen, eigene Excel-Datei)

def test_process_levels_limited_to_three():
    ok = _sheet_with({"Prozesse": [{"Name": "L1"}, {"Name": "L2", "Übergeordnet": "L1"}, {"Name": "L3", "Übergeordnet": "L2"}]})
    assert excel.parse_workbook(ok).errors == []
    deep = _sheet_with({"Prozesse": [{"Name": "L1"}, {"Name": "L2", "Übergeordnet": "L1"},
                                     {"Name": "L3", "Übergeordnet": "L2"}, {"Name": "L4", "Übergeordnet": "L3"}]})
    errors = excel.parse_workbook(deep).errors
    assert any("'L4' liegt auf Ebene 4" in e for e in errors)


def test_sample_processes_have_three_levels_and_shared_capabilities():
    from app.sample import sample_dataset
    data = sample_dataset()
    depth = excel._depths(data["processes"])
    assert set(depth.values()) == {1, 2, 3}
    counts = {}
    for p in data["processes"]:
        for c in p["capabilityIds"]:
            counts[c] = counts.get(c, 0) + 1
    assert max(counts.values()) >= 3  # eine Capability in mehreren Prozessen


def _process_file(rows):
    wb = load_workbook(io.BytesIO(excel.build_workbook(None, only=["processes"])))
    ws = wb["Prozesse"]
    headers = [c.value for c in ws[1]]
    for row in rows:
        ws.append([row.get(h, "") for h in headers])
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def test_process_file_has_only_process_sheet(clients):
    for path in ("excel/processes/template", "excel/processes/export"):
        r = clients["viewer"].get(f"/api/t/{clients['A']}/{path}")
        assert r.status_code == 200 and r.headers["content-type"] == XLSX
        wb = load_workbook(io.BytesIO(r.content))
        assert [n for n in wb.sheetnames if n not in ("Anleitung", "Listen")] == ["Prozesse"]


def test_process_export_in_tree_order_with_level():
    from app.sample import sample_dataset
    data = sample_dataset()
    wb = load_workbook(io.BytesIO(excel.build_workbook(data, only=["processes"])))
    ws = wb["Prozesse"]
    headers = [c.value for c in ws[1]]
    rows = [dict(zip(headers, r)) for r in ws.iter_rows(min_row=2, values_only=True)]
    names = [r["Name"] for r in rows]
    assert names.index("Störung beheben") < names.index("Störung erkennen") < names.index("Schaltung durchführen")
    assert {r["Name"]: r["Ebene"] for r in rows}["Zahlung überwachen"] == 3


def test_process_import_replaces_only_processes(clients):
    ed, a = clients["editor"], clients["A"]
    data = demo_dataset()
    data["processes"] = [{"id": "p-alt", "name": "Alt", "parentId": None, "capabilityIds": []},
                         {"id": "p-bleibt", "name": "Bleibt", "parentId": None, "capabilityIds": [],
                          "comments": [{"id": "k", "author": "x", "ts": "2026-12-10T10:00:00Z", "text": "Notiz"}]}]
    data["applications"][0]["processIds"] = ["p-alt", "p-bleibt"]
    assert ed.put(f"/api/t/{a}/data", json={"version": 1, "data": data}).status_code == 200
    content = _process_file([
        {"ID": "p-bleibt", "Name": "Bleibt", "Capabilities": "Finance"},
        {"Name": "Kind", "Übergeordnet": "Bleibt", "Capabilities": "Finance; billing"},
        {"Name": "Enkel", "Übergeordnet": "Kind", "Capabilities": "Billing"},
    ])
    check = ed.post(f"/api/t/{a}/excel/processes/import", files={"file": ("p.xlsx", content, XLSX)}).json()
    assert check["ok"] and check["counts"] == {"processes": 3} and not check["applied"]
    applied = ed.post(f"/api/t/{a}/excel/processes/import?apply=true&version=2",
                      files={"file": ("p.xlsx", content, XLSX)}).json()
    assert applied["applied"] and applied["version"] == 3
    after = ed.get(f"/api/t/{a}/data").json()["data"]
    procs = {p["name"]: p for p in after["processes"]}
    assert set(procs) == {"Bleibt", "Kind", "Enkel"}
    assert procs["Kind"]["parentId"] == "p-bleibt" and procs["Enkel"]["parentId"] == procs["Kind"]["id"]
    assert procs["Kind"]["capabilityIds"] == ["c1", "c2"]  # n:m, Name ohne Gross/Klein
    assert procs["Bleibt"]["comments"][0]["text"] == "Notiz"
    assert after["applications"][0]["processIds"] == ["p-bleibt"]  # Verweis auf gelöschten Prozess entfernt
    assert [c["name"] for c in after["capabilities"]] == ["Finance", "Billing"]  # Rest unverändert
    assert len(after["applications"]) == 2 and after["projects"] == data["projects"]


def test_process_import_errors_and_rights(clients):
    ed, a = clients["editor"], clients["A"]
    bad = _process_file([{"Name": "P", "Capabilities": "Gibts nicht"}, {"Name": "Q", "Übergeordnet": "Fehlt"},
                         {"Name": "L1"}, {"Name": "L2", "Übergeordnet": "L1"}, {"Name": "L3", "Übergeordnet": "L2"},
                         {"Name": "L4", "Übergeordnet": "L3"}])
    res = ed.post(f"/api/t/{a}/excel/processes/import?apply=true", files={"file": ("p.xlsx", bad, XLSX)}).json()
    assert not res["applied"] and len(res["errors"]) == 3
    assert clients["viewer"].post(f"/api/t/{a}/excel/processes/import",
                                  files={"file": ("p.xlsx", bad, XLSX)}).status_code == 403
    assert clients["badmin"].get(f"/api/t/{a}/excel/processes/export").status_code == 404


def test_process_import_conflict_when_data_changed(clients, monkeypatch):
    ed, a = clients["editor"], clients["A"]
    content = _process_file([{"Name": "P"}])
    original = excel.parse_workbook

    def parse_then_change(*args, **kwargs):
        result = original(*args, **kwargs)
        clients["admin"].post(f"/api/t/{a}/sample")  # jemand ändert die Daten während der Prüfung
        return result

    monkeypatch.setattr(excel, "parse_workbook", parse_then_change)
    r = ed.post(f"/api/t/{a}/excel/processes/import?apply=true", files={"file": ("p.xlsx", content, XLSX)})
    assert r.status_code == 409


def test_process_excel_with_realistic_volume():
    """10 Prozesse auf Ebene 1, 50 auf Ebene 2, 200 auf Ebene 3: Export und Import bleiben vollständig und schnell."""
    import time as _time

    from app import sample
    data = sample.sample_dataset()
    caps = [c["id"] for c in data["capabilities"]]
    data["processes"] = []
    n = 0
    for a in range(1, 11):
        data["processes"].append({"id": f"p{a}", "name": f"Prozess {a:02d}", "type": "Prozess", "capabilityIds": []})
        for b in range(1, 6):
            data["processes"].append({"id": f"p{a}-{b}", "name": f"Prozess {a}.{b}", "type": "Prozess",
                                      "parentId": f"p{a}", "capabilityIds": [caps[n % len(caps)]]})
            n += 1
            for c in range(1, 5):
                data["processes"].append({"id": f"p{a}-{b}-{c}", "name": f"Prozess {a}.{b}.{c}", "type": "Prozess",
                                          "parentId": f"p{a}-{b}",
                                          "capabilityIds": [caps[n % len(caps)], caps[(n + 3) % len(caps)]]})
                n += 1
    start = _time.monotonic()
    content = excel.build_workbook(data, only=["processes"])
    result = excel.parse_workbook(content, only=["processes"], base=data)
    assert _time.monotonic() - start < 10
    assert not result.errors
    procs = result.data["processes"]
    assert len(procs) == 260
    by_name = {p["name"]: p for p in procs}
    depths = excel._depths(procs)
    levels = [sum(1 for p in procs if depths.get(p["id"]) == lv) for lv in (1, 2, 3)]
    assert levels == [10, 50, 200]
    assert by_name["Prozess 10.5.4"]["parentId"] == by_name["Prozess 10.5"]["id"]
    assert len(by_name["Prozess 3.2.1"]["capabilityIds"]) == 2


def test_capability_roadmap_columns():
    """Capability-Roadmap (11.12.2026): Zielreifegrad, Ausbau ab/bis und Roadmap-Status gehen per Excel hin und zurück."""
    from app import sample
    data = sample.sample_dataset()
    caps = data["capabilities"]
    by_id = {c["id"]: c for c in caps}

    def depth(c):
        n = 0
        while c.get("parentId"):
            c = by_id[c["parentId"]]
            n += 1
        return n

    assert {depth(c) for c in caps} == {0, 1, 2, 3}  # L0 bis L3 in den Musterdaten
    dated = [c for c in caps if c.get("plannedStart")]
    assert dated and all(c["plannedEnd"] >= c["plannedStart"] for c in dated)
    result = excel.parse_workbook(excel.build_workbook(data))
    assert not result.errors
    back = {c["name"]: c for c in result.data["capabilities"]}
    for c in dated:
        b = back[c["name"]]
        assert (b["plannedStart"], b["plannedEnd"], b["targetMaturity"], b["roadmapStatus"]) == \
            (c["plannedStart"], c["plannedEnd"], c["targetMaturity"], c["roadmapStatus"])

    wb = load_workbook(io.BytesIO(excel.build_workbook(data)))
    ws = wb["Capabilities"]
    headers = [cell.value for cell in ws[1]]
    ws.cell(row=2, column=headers.index("Roadmap-Status") + 1, value="Irgendwann")
    ws.cell(row=2, column=headers.index("Zielreifegrad (1-5)") + 1, value=9)
    ws.cell(row=2, column=headers.index("Ausbau ab") + 1, value="kein Datum")
    buf = io.BytesIO()
    wb.save(buf)
    errors = " ".join(excel.parse_workbook(buf.getvalue()).errors)
    assert "Roadmap-Status" in errors and "Zielreifegrad" in errors and "Ausbau ab" in errors


def test_project_phases_and_procurement_start():
    """Datenversion 5: Projektphasen je Von/Bis und Start Beschaffung Nachfolgelösung kommen aus dem Excel."""
    content = _sheet_with({
        "Applikationen": [{"Name": "App X", "Start Beschaffung Nachfolgelösung": "2027-02-01"}],
        "Projekte": [{"Name": "P1", "Konzeptphase von": "2027-01-01", "Konzeptphase bis": "2027-03-31",
                      "Beschaffungsphase von": "2027-04-01", "Beschaffungsphase bis": "2027-09-30",
                      "Realisierungsphase von": "2027-10-01", "Realisierungsphase bis": "2028-12-31"}],
    })
    result = excel.parse_workbook(content)
    assert result.errors == []
    assert result.data["applications"][0]["procurementStart"] == "2027-02-01"
    assert result.data["projects"][0]["phaseDates"] == {
        "conceptFrom": "2027-01-01", "conceptTo": "2027-03-31", "procurementFrom": "2027-04-01",
        "procurementTo": "2027-09-30", "realizationFrom": "2027-10-01", "realizationTo": "2028-12-31"}


def test_project_phase_end_before_start_is_rejected():
    content = _sheet_with({"Projekte": [{"Name": "P1", "Beschaffungsphase von": "2027-04-01",
                                         "Beschaffungsphase bis": "2027-01-31"}]})
    result = excel.parse_workbook(content)
    assert any("Beschaffungsphase endet vor ihrem Beginn" in e for e in result.errors)
