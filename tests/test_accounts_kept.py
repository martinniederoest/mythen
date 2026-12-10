"""Benutzerkonten werden nie gelöscht (Entscheid 10.12.2026).

Weder Updates (Neustart, db.init), Musterdaten, Excel-Import, Wiederherstellen eines Stands, Entfernen aus einem
Mandanten, Entzug des Systemadmins noch Löschen eines Mandanten dürfen ein Konto entfernen. Konten werden nur gesperrt.
"""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def _accounts(db):
    with db.tx() as conn:
        return {r["username"] for r in conn.execute("SELECT username FROM users")}


def test_no_code_deletes_accounts():
    for path in (ROOT / "app").glob("*.py"):
        text = path.read_text(encoding="utf-8")
        assert not re.search(r"DELETE\s+FROM\s+users\b", text, re.I), f"{path.name} löscht Konten"
        assert not re.search(r"DROP\s+TABLE\s+(IF\s+EXISTS\s+)?users\b", text, re.I), f"{path.name} löscht Konten"


def test_docker_keeps_database_in_volume():
    dockerfile = (ROOT / "Dockerfile").read_text(encoding="utf-8")
    assert "MYTHEN_DB=/data/" in dockerfile and "VOLUME /data" in dockerfile


def test_updates_and_data_changes_keep_accounts(clients):
    main, db, root, ed, a, b = clients["main"], clients["db"], clients["root"], clients["editor"], clients["A"], clients["B"]
    before = _accounts(db)
    assert len(before) == 5

    db.init()  # wie beim Neustart nach einem Update
    db.init()
    assert _accounts(db) == before

    assert ed.post(f"/api/t/{a}/sample").status_code == 200
    xlsx = ed.get(f"/api/t/{a}/excel/export").content
    assert ed.post(f"/api/t/{a}/excel/import?apply=true",
                   files={"file": ("m.xlsx", xlsx, "application/octet-stream")}).status_code == 200
    hist = clients["admin"].get(f"/api/t/{a}/history").json()
    assert clients["admin"].post(f"/api/t/{a}/history/{hist[-1]['id']}/restore").status_code == 200
    assert _accounts(db) == before

    viewer_id = next(u["id"] for u in root.get("/api/admin/users").json() if u["username"] == "viewer")
    assert clients["admin"].delete(f"/api/t/{a}/users/{viewer_id}").status_code == 200
    root_id = next(u["id"] for u in root.get("/api/admin/users").json() if u["username"] == "root")
    chef = root.post("/api/admin/users", json={"username": "chef", "role": "admin"}).json()
    assert root.patch(f"/api/admin/users/{chef['id']}", json={"isSuperadmin": False}).status_code == 200
    assert root.delete(f"/api/tenants/{b}").status_code == 200
    assert root.delete(f"/api/admin/users/{chef['id']}").status_code == 405
    assert root.delete(f"/api/admin/users/{root_id}").status_code == 405
    assert _accounts(db) == before | {"chef"}
