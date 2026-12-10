import io

from openpyxl import load_workbook

from app import excel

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
        "zielbilder": [{"id": "z1", "name": "Zielbild 2027", "targetDate": "2027-12-31",
                        "entries": [{"id": "ze1", "capabilityId": "c2", "applicationId": "a2", "note": "x"}]},
                       {"id": "z2", "name": "Leer", "targetDate": "", "entries": []}],
    }


def strip_zielbild_ids(data):
    for z in data["zielbilder"]:
        z.pop("id")
        for e in z["entries"]:
            e.pop("id")
    return data


def test_roundtrip_keeps_everything():
    data = demo_dataset()
    result = excel.parse_workbook(excel.build_workbook(data))
    assert result.errors == []
    assert strip_zielbild_ids(result.data) == strip_zielbild_ids(demo_dataset())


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
