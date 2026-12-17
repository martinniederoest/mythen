"""MythenApp server: serves the browser app (web/) and its API.

Runs at the root of its own address (e.g. http://localhost:8642 on the Mac mini). Behind Caddy on agadi.ch it is
mounted at /mythen with the prefix stripped (handle_path); MYTHEN_BASE_PATH=/mythen limits the login cookie to it.
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import os
import tempfile
import time
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, Request, Response, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import archimate, auth, backup, db, excel, migrate, model, reference, release, scenarios

WEB_DIR = Path(os.environ.get("MYTHEN_WEB_DIR", Path(__file__).resolve().parent.parent / "web"))
BASE_PATH = os.environ.get("MYTHEN_BASE_PATH", "").rstrip("/")
COOKIE_SECURE = os.environ.get("MYTHEN_COOKIE_SECURE", "true").lower() != "false"
ENV_LABEL = os.environ.get("MYTHEN_ENV_LABEL", "").strip()[:80]  # z. B. "TESTUMGEBUNG" (roter Balken in der App)
MAX_UPLOAD_BYTES = int(os.environ.get("MYTHEN_MAX_UPLOAD_MB", "10")) * 1024 * 1024
HISTORY_KEEP = 50
BACKUP_CHECK_SECONDS = 600
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"



@asynccontextmanager
async def lifespan(_app):
    auth.check_sso_environment()
    try:
        backup.before_start(BUILD)  # neuer Code? zuerst sichern, dann erst die Datenbank anpassen
    except Exception as exc:  # eine fehlgeschlagene Sicherung darf den Start nicht verhindern, aber ins Log
        print(f"Sicherung vor dem Start fehlgeschlagen: {exc}", flush=True)
    db.init()
    task = asyncio.create_task(_backup_loop())
    yield
    task.cancel()


async def _backup_loop():
    """Tagessicherung: alle 10 Minuten prüfen, ob die heutige schon gemacht ist."""
    while True:
        try:
            await asyncio.to_thread(backup.daily)
        except Exception as exc:
            print(f"Tagessicherung fehlgeschlagen: {exc}", flush=True)
        await asyncio.sleep(BACKUP_CHECK_SECONDS)


app = FastAPI(title="MythenApp", docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)


@app.exception_handler(RequestValidationError)
async def invalid_request(request: Request, exc: RequestValidationError):
    # Nur die betroffenen Felder nennen, nie die gesendeten Werte zurückgeben (z. B. Passwörter).
    fields = sorted({".".join(str(p) for p in e.get("loc", [])[1:]) or "Anfrage" for e in exc.errors()})
    return JSONResponse({"detail": "Ungültige Angaben: " + ", ".join(fields[:5])}, status_code=422)


@app.middleware("http")
async def security(request: Request, call_next):
    # Simple CSRF guard: every state-changing API call must come from our own script (custom header -> the browser
    # would need a CORS preflight, which this server never allows). The cookie is SameSite=Strict as well.
    if request.method not in ("GET", "HEAD", "OPTIONS") and request.url.path.startswith("/api/"):
        if request.headers.get("x-mythen") != "1":
            return JSONResponse({"detail": "Ungültige Anfrage."}, status_code=403)
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("Referrer-Policy", "same-origin")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault(
        "Content-Security-Policy",
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
        "connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
    )
    response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
    if COOKIE_SECURE:
        response.headers.setdefault("Strict-Transport-Security", "max-age=31536000")
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    else:
        # Always revalidate the app files so a new version is picked up right after a deploy.
        response.headers.setdefault("Cache-Control", "no-cache")
    return response


# ---------------------------------------------------------------- health + session

def _build_id() -> str:
    """Kennung der laufenden Version (Prüfsumme über Server- und Browser-Code). Ändert sie sich, bietet die
    Browser-App «Neue Version – bitte neu laden» an."""
    h = hashlib.sha256()
    for folder in (Path(__file__).resolve().parent, WEB_DIR):
        for f in sorted(folder.rglob("*")):
            if f.is_file() and f.suffix in (".py", ".js", ".html", ".css"):
                h.update(f.name.encode())
                h.update(f.read_bytes())
    return h.hexdigest()[:12]


BUILD = _build_id()


@app.get("/healthz")
def healthz():
    with db.tx() as conn:
        conn.execute("SELECT 1").fetchone()
    return {"status": "ok", "build": BUILD, "environment": ENV_LABEL}


class LoginIn(BaseModel):
    username: str = Field(min_length=1, max_length=100)
    password: str = Field(min_length=1, max_length=200)


@app.post("/api/login")
def login(body: LoginIn, request: Request, response: Response):
    if auth.sso():
        raise HTTPException(status_code=400, detail="Die Anmeldung läuft über Databricks.")
    username = body.username.strip()
    ip = request.client.host if request.client else None
    if auth.is_throttled(username, ip):
        raise HTTPException(status_code=429, detail="Zu viele Fehlversuche. Bitte in 15 Minuten nochmals versuchen.")
    user = auth.authenticate(username, body.password)
    if user is None:
        auth.record_fail(username, ip)
        with db.tx() as conn:
            db.audit(conn, username, "login_failed")
        raise HTTPException(status_code=401, detail="Benutzername oder Passwort falsch.")
    auth.clear_fails(username)
    token = auth.create_session(user["id"])
    response.set_cookie(
        auth.COOKIE_NAME, token, max_age=auth.SESSION_DAYS * 86400, httponly=True, secure=COOKIE_SECURE,
        samesite="strict", path=BASE_PATH or "/",
    )
    with db.tx() as conn:
        db.audit(conn, user["username"], "login")
    return auth.public_user(user)


@app.post("/api/logout")
def logout(request: Request, response: Response):
    token = request.cookies.get(auth.COOKIE_NAME)
    if token:
        auth.delete_session(token)
    response.delete_cookie(auth.COOKIE_NAME, path=BASE_PATH or "/")
    return {"ok": True}


@app.get("/api/me")
def me(user=Depends(auth.current_user)):
    with db.tx() as conn:
        tenants = _tenants_for(conn, user)
    return {**auth.public_user(user), "tenants": tenants}


class PasswordIn(BaseModel):
    current: str = Field(max_length=200)
    new: str = Field(max_length=200)


@app.post("/api/me/password")
def change_password(body: PasswordIn, request: Request, user=Depends(auth.current_user)):
    if auth.sso():
        raise HTTPException(status_code=400, detail="Passwörter verwaltet Entra ID (Anmeldung über Databricks).")
    if not auth.verify_password(user["password_hash"], body.current):
        raise HTTPException(status_code=400, detail="Das aktuelle Passwort stimmt nicht.")
    problem = auth.check_password_rules(body.new)
    if problem:
        raise HTTPException(status_code=400, detail=problem)
    if body.new == body.current:
        raise HTTPException(status_code=400, detail="Das neue Passwort muss sich vom alten unterscheiden.")
    with db.tx() as conn:
        conn.execute(
            "UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?",
            (auth.hash_password(body.new), user["id"]),
        )
        auth.delete_user_sessions(conn, user["id"], keep_token=request.cookies.get(auth.COOKIE_NAME))
        db.audit(conn, user["username"], "password_changed")
    return {"ok": True}


# ---------------------------------------------------------------- tenants (Mandanten)

def _tenants_for(conn, user) -> list[dict]:
    if user["is_superadmin"]:
        rows = conn.execute("SELECT id, name, 'admin' AS role FROM tenants ORDER BY name COLLATE NOCASE").fetchall()
    else:
        rows = conn.execute(
            "SELECT t.id, t.name, m.role FROM tenants t JOIN memberships m ON m.tenant_id = t.id "
            "WHERE m.user_id = ? ORDER BY t.name COLLATE NOCASE", (user["id"],)
        ).fetchall()
    return [dict(r) for r in rows]


class TenantIn(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    sample: bool = False
    copyAccessFrom: int | None = None  # Zugriffe (Benutzer und Rollen) aus diesem Mandanten übernehmen
    template: str | None = Field(default=None, pattern="^(energie)$")  # Startvorlage: Referenzmodell Energie


class TenantPatch(BaseModel):
    name: str = Field(min_length=2, max_length=80)


@app.get("/api/tenants")
def list_tenants(user=Depends(auth.current_user)):
    with db.tx() as conn:
        tenants = _tenants_for(conn, user)
        if user["is_superadmin"]:
            for t in tenants:
                t["members"] = conn.execute("SELECT COUNT(*) FROM memberships WHERE tenant_id = ?",
                                            (t["id"],)).fetchone()[0]
                t["createdAt"] = conn.execute("SELECT created_at FROM tenants WHERE id = ?",
                                              (t["id"],)).fetchone()[0]
    return tenants


@app.post("/api/tenants", status_code=201)
def create_tenant(body: TenantIn, user=Depends(auth.require_superadmin)):
    name = body.name.strip()
    with db.tx() as conn:
        if conn.execute("SELECT 1 FROM tenants WHERE name = ?", (name,)).fetchone():
            raise HTTPException(status_code=409, detail="Diesen Mandanten gibt es schon.")
        source = None
        if body.copyAccessFrom is not None:
            source = conn.execute("SELECT * FROM tenants WHERE id = ?", (body.copyAccessFrom,)).fetchone()
            if source is None:
                raise HTTPException(status_code=404, detail="Mandant für die Zugriffe nicht gefunden.")
        tid = db.create_tenant(conn, name, sample=body.sample)
        if body.template == "energie" and not body.sample:
            conn.execute("UPDATE datasets SET data = ? WHERE tenant_id = ?",
                         (json.dumps(reference.energy_dataset(), ensure_ascii=False), tid))
        copied = 0
        if source is not None:
            copied = conn.execute("INSERT INTO memberships (user_id, tenant_id, role) "
                                  "SELECT user_id, ?, role FROM memberships WHERE tenant_id = ?", (tid, source["id"])).rowcount
        db.audit(conn, user["username"], "tenant_created", name + (" (mit Musterdaten)" if body.sample else "")
                 + (" (Referenzmodell Energie)" if body.template == "energie" and not body.sample else "")
                 + (f" (Zugriffe von {source['name']}: {copied})" if source is not None else ""), tid)
    return {"id": tid, "name": name, "role": "admin", "copiedAccess": copied}


@app.patch("/api/tenants/{tenant_id}")
def rename_tenant(tenant_id: int, body: TenantPatch, user=Depends(auth.require_superadmin)):
    name = body.name.strip()
    with db.tx() as conn:
        if conn.execute("SELECT 1 FROM tenants WHERE id = ?", (tenant_id,)).fetchone() is None:
            raise HTTPException(status_code=404, detail="Mandant nicht gefunden.")
        if conn.execute("SELECT 1 FROM tenants WHERE name = ? AND id != ?", (name, tenant_id)).fetchone():
            raise HTTPException(status_code=409, detail="Diesen Mandanten gibt es schon.")
        conn.execute("UPDATE tenants SET name = ? WHERE id = ?", (name, tenant_id))
        db.audit(conn, user["username"], "tenant_renamed", name, tenant_id)
    return {"id": tenant_id, "name": name}


@app.delete("/api/tenants/{tenant_id}")
def delete_tenant(tenant_id: int, user=Depends(auth.require_superadmin)):
    with db.tx() as conn:
        row = conn.execute("SELECT * FROM tenants WHERE id = ?", (tenant_id,)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Mandant nicht gefunden.")
        members = [r["user_id"] for r in conn.execute("SELECT user_id FROM memberships WHERE tenant_id = ?",
                                                       (tenant_id,))]
        conn.execute("DELETE FROM tenants WHERE id = ?", (tenant_id,))
        # Accounts are never deleted (decision 10.12.2026): members only lose this tenant and stay under "Alle Konten".
        db.audit(conn, user["username"], "tenant_deleted", row["name"])
    return {"ok": True}


# ---------------------------------------------------------------- dataset (per tenant)

def _read_dataset(conn, tenant_id: int):
    return conn.execute("SELECT * FROM datasets WHERE tenant_id = ?", (tenant_id,)).fetchone()


def _store_dataset(conn, access, data: dict, action: str, detail: str = "") -> int:
    tid = access.tenant_id
    row = _read_dataset(conn, tid)
    conn.execute(
        "INSERT INTO dataset_history (tenant_id, ts, version, data, updated_by, replaced_by, action) "
        "VALUES (?, ?, ?, ?, ?, ?, ?)",
        (tid, time.time(), row["version"], row["data"], row["updated_by"], access.username, action),
    )
    conn.execute(
        "DELETE FROM dataset_history WHERE tenant_id = ? AND id NOT IN "
        "(SELECT id FROM dataset_history WHERE tenant_id = ? ORDER BY id DESC LIMIT ?)",
        (tid, tid, HISTORY_KEEP),
    )
    new_version = row["version"] + 1
    conn.execute(
        "UPDATE datasets SET data = ?, version = ?, updated_at = ?, updated_by = ? WHERE tenant_id = ?",
        (json.dumps(data, ensure_ascii=False), new_version, time.time(), access.username, tid),
    )
    db.audit(conn, access.username, action, detail, tid)
    return new_version


@app.get("/api/t/{tenant_id}/data")
def get_data(access=Depends(auth.require("viewer"))):
    with db.tx() as conn:
        row = _read_dataset(conn, access.tenant_id)
    return {"version": row["version"], "updatedAt": row["updated_at"], "updatedBy": row["updated_by"],
            "role": access.role, "data": model.normalize(json.loads(row["data"]))}


@app.get("/api/t/{tenant_id}/data/state")
def data_state(access=Depends(auth.require("viewer"))):
    """Kleine Abfrage für offene Browser (alle 30 s): Hat jemand gespeichert? Gibt es eine neue App-Version?"""
    with db.tx() as conn:
        row = conn.execute("SELECT version, updated_at, updated_by FROM datasets WHERE tenant_id = ?",
                           (access.tenant_id,)).fetchone()
    return {"version": row["version"], "updatedAt": row["updated_at"], "updatedBy": row["updated_by"], "build": BUILD}


class DataIn(BaseModel):
    version: int
    data: dict


@app.put("/api/t/{tenant_id}/data")
async def put_data(request: Request, access=Depends(auth.require("editor"))):
    raw = await request.body()
    if len(raw) > model.MAX_DATASET_BYTES:
        raise HTTPException(status_code=413, detail="Die Daten sind zu gross.")
    try:
        body = DataIn.model_validate_json(raw)
    except Exception:
        raise HTTPException(status_code=422, detail="Ungültige Daten.")
    errors = model.check_dataset(model.normalize(body.data))
    if errors:
        raise HTTPException(status_code=422, detail="; ".join(errors[:5]))
    with db.tx() as conn:
        row = _read_dataset(conn, access.tenant_id)
        if row["version"] == body.version:
            return {"version": _store_dataset(conn, access, body.data, "data_saved")}
        # Gleichzeitiges Arbeiten (Betrieb, 11.12.2026): jemand hat inzwischen gespeichert. Die Änderungen dieses
        # Browsers (Stand body.version -> body.data) werden Feld für Feld auf den aktuellen Stand übertragen.
        base = None
        if body.version < row["version"]:
            base = conn.execute("SELECT data FROM dataset_history WHERE tenant_id = ? AND version = ? "
                                "ORDER BY id DESC LIMIT 1", (access.tenant_id, body.version)).fetchone()
        if base is None:
            raise HTTPException(
                status_code=409,
                detail=f"Die Daten wurden inzwischen von {row['updated_by'] or 'jemand anderem'} geändert. "
                       "Bitte Seite neu laden.",
            )
        merged, conflicts = scenarios.merge(model.normalize(json.loads(base["data"])), model.normalize(body.data),
                                            model.normalize(json.loads(row["data"])))
        other = row["updated_by"] or "jemand anderem"
        version = _store_dataset(conn, access, merged, "data_merged",
                                 f"zusammengeführt mit Änderungen von {other}"
                                 + (f", {len(conflicts)} Konflikt(e)" if conflicts else ""))
    return {"version": version, "merged": True, "mergedWith": other, "data": merged, "conflicts": conflicts}


@app.post("/api/t/{tenant_id}/sample")
def load_sample(access=Depends(auth.require("editor"))):
    from .sample import sample_dataset

    with db.tx() as conn:
        version = _store_dataset(conn, access, sample_dataset(), "sample_loaded")
    return {"version": version}


@app.post("/api/t/{tenant_id}/reference/energie")
def add_reference_model(access=Depends(auth.require("editor"))):
    """Ergänzt die Daten um das Referenzmodell Energie (bestehende Capabilities gleichen Namens bleiben)."""
    with db.tx() as conn:
        data = model.normalize(json.loads(_read_dataset(conn, access.tenant_id)["data"]))
        added = reference.add_energy_model(data)
        version = _store_dataset(conn, access, data, "reference_added", f"Referenzmodell Energie: {added} Capabilities")
    return {"version": version, "added": added}


@app.get("/api/t/{tenant_id}/archimate")
def archimate_export(access=Depends(auth.require("viewer"))):
    with db.tx() as conn:
        data = model.normalize(json.loads(_read_dataset(conn, access.tenant_id)["data"]))
    stamp = time.strftime("%Y-%m-%d")
    xml = archimate.build_exchange(data, f"Mythen – {access.tenant['name']}")
    name = _filename_part(access.tenant["name"])
    return Response(xml, media_type="application/xml",
                    headers={"Content-Disposition": f'attachment; filename="mythen-{name}-{stamp}-archimate.xml"'})


# ---------------------------------------------------------------- Szenarien

class ScenarioIn(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    description: str = Field(default="", max_length=2000)


class ScenarioPatch(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=80)
    description: str | None = Field(default=None, max_length=2000)


class ApplyIn(BaseModel):
    force: bool = False


def _scenario(conn, tenant_id: int, sid: int):
    row = conn.execute("SELECT * FROM scenarios WHERE id = ? AND tenant_id = ?", (sid, tenant_id)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Szenario nicht gefunden.")
    return row


def _scenario_out(row, ist: dict | None = None) -> dict:
    out = {"id": row["id"], "name": row["name"], "description": row["description"], "status": row["status"],
           "version": row["version"], "baseVersion": row["base_version"], "createdAt": row["created_at"],
           "createdBy": row["created_by"], "updatedAt": row["updated_at"], "updatedBy": row["updated_by"]}
    if ist is not None:
        out["changes"] = scenarios.summary(scenarios.diff(json.loads(row["base_data"]), json.loads(row["data"])))
    return out


@app.get("/api/t/{tenant_id}/scenarios")
def list_scenarios(access=Depends(auth.require("viewer"))):
    with db.tx() as conn:
        ist = _read_dataset(conn, access.tenant_id)
        rows = conn.execute("SELECT * FROM scenarios WHERE tenant_id = ? ORDER BY id DESC", (access.tenant_id,)).fetchall()
    return {"istVersion": ist["version"], "scenarios": [_scenario_out(r, {}) for r in rows]}


@app.post("/api/t/{tenant_id}/scenarios", status_code=201)
def create_scenario(body: ScenarioIn, access=Depends(auth.require("editor"))):
    with db.tx() as conn:
        count = conn.execute("SELECT COUNT(*) FROM scenarios WHERE tenant_id = ?", (access.tenant_id,)).fetchone()[0]
        if count >= scenarios.MAX_PER_TENANT:
            raise HTTPException(status_code=409, detail=f"Höchstens {scenarios.MAX_PER_TENANT} Szenarien je Mandant.")
        ist = _read_dataset(conn, access.tenant_id)
        now = time.time()
        sid = conn.execute(
            "INSERT INTO scenarios (tenant_id, name, description, data, base_data, base_version, created_at, created_by,"
            " updated_at, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (access.tenant_id, body.name.strip(), body.description.strip(), ist["data"], ist["data"], ist["version"],
             now, access.username, now, access.username)).lastrowid
        db.audit(conn, access.username, "scenario_created", body.name.strip(), access.tenant_id)
        row = _scenario(conn, access.tenant_id, sid)
    return _scenario_out(row)


@app.patch("/api/t/{tenant_id}/scenarios/{sid}")
def update_scenario(sid: int, body: ScenarioPatch, access=Depends(auth.require("editor"))):
    with db.tx() as conn:
        row = _scenario(conn, access.tenant_id, sid)
        name = body.name.strip() if body.name is not None else row["name"]
        desc = body.description.strip() if body.description is not None else row["description"]
        conn.execute("UPDATE scenarios SET name = ?, description = ?, updated_at = ?, updated_by = ? WHERE id = ?",
                     (name, desc, time.time(), access.username, sid))
        row = _scenario(conn, access.tenant_id, sid)
    return _scenario_out(row)


@app.delete("/api/t/{tenant_id}/scenarios/{sid}")
def delete_scenario(sid: int, access=Depends(auth.require("editor"))):
    with db.tx() as conn:
        row = _scenario(conn, access.tenant_id, sid)
        conn.execute("DELETE FROM scenarios WHERE id = ?", (sid,))
        db.audit(conn, access.username, "scenario_deleted", row["name"], access.tenant_id)
    return {"ok": True}


@app.get("/api/t/{tenant_id}/scenarios/{sid}/data")
def get_scenario_data(sid: int, access=Depends(auth.require("viewer"))):
    with db.tx() as conn:
        row = _scenario(conn, access.tenant_id, sid)
    return {"version": row["version"], "updatedAt": row["updated_at"], "updatedBy": row["updated_by"],
            "role": access.role, "scenario": _scenario_out(row), "data": model.normalize(json.loads(row["data"]))}


@app.put("/api/t/{tenant_id}/scenarios/{sid}/data")
async def put_scenario_data(sid: int, request: Request, access=Depends(auth.require("editor"))):
    raw = await request.body()
    if len(raw) > model.MAX_DATASET_BYTES:
        raise HTTPException(status_code=413, detail="Die Daten sind zu gross.")
    try:
        body = DataIn.model_validate_json(raw)
    except Exception:
        raise HTTPException(status_code=422, detail="Ungültige Daten.")
    errors = model.check_dataset(model.normalize(body.data))
    if errors:
        raise HTTPException(status_code=422, detail="; ".join(errors[:5]))
    with db.tx() as conn:
        row = _scenario(conn, access.tenant_id, sid)
        if row["status"] != "offen":
            raise HTTPException(status_code=409, detail="Das Szenario wurde schon übernommen und ist abgeschlossen.")
        if row["version"] != body.version:
            raise HTTPException(status_code=409, detail=f"Das Szenario wurde inzwischen von {row['updated_by']} "
                                                        "geändert. Bitte Seite neu laden.")
        conn.execute("UPDATE scenarios SET data = ?, version = version + 1, updated_at = ?, updated_by = ? WHERE id = ?",
                     (json.dumps(body.data, ensure_ascii=False), time.time(), access.username, sid))
    return {"version": row["version"] + 1}


@app.get("/api/t/{tenant_id}/scenarios/{sid}/compare")
def compare_scenario(sid: int, access=Depends(auth.require("viewer"))):
    with db.tx() as conn:
        row = _scenario(conn, access.tenant_id, sid)
        ist = _read_dataset(conn, access.tenant_id)
    current = model.normalize(json.loads(ist["data"]))
    data = model.normalize(json.loads(row["data"]))
    base = model.normalize(json.loads(row["base_data"]))
    _, conflicts = scenarios.merge(base, data, current)
    return {"scenario": _scenario_out(row), "istVersion": ist["version"],
            "istChanged": ist["version"] != row["base_version"],
            "diff": scenarios.diff(current, data), "conflicts": conflicts}


@app.post("/api/t/{tenant_id}/scenarios/{sid}/apply")
def apply_scenario(sid: int, body: ApplyIn | None = None, access=Depends(auth.require("admin"))):
    force = bool(body and body.force)
    with db.tx() as conn:
        row = _scenario(conn, access.tenant_id, sid)
        if row["status"] != "offen":
            raise HTTPException(status_code=409, detail="Das Szenario wurde schon übernommen.")
        ist = _read_dataset(conn, access.tenant_id)
        merged, conflicts = scenarios.merge(model.normalize(json.loads(row["base_data"])),
                                            model.normalize(json.loads(row["data"])),
                                            model.normalize(json.loads(ist["data"])))
        if conflicts and not force:
            return JSONResponse(status_code=409, content={
                "detail": f"{len(conflicts)} Konflikt(e) mit Änderungen im Ist.", "conflicts": conflicts})
        errors = model.check_dataset(merged)
        if errors:
            raise HTTPException(status_code=422, detail="; ".join(errors[:5]))
        version = _store_dataset(conn, access, merged, "scenario_applied",
                                 f"{row['name']}" + (f" ({len(conflicts)} Konflikte, Szenario gewinnt)" if conflicts else ""))
        conn.execute("UPDATE scenarios SET status = 'übernommen', updated_at = ?, updated_by = ? WHERE id = ?",
                     (time.time(), access.username, sid))
    return {"version": version, "conflicts": len(conflicts)}


# ---------------------------------------------------------------- Excel

def _filename_part(name: str) -> str:
    return "".join(c if c.isalnum() else "-" for c in name).strip("-").lower() or "mandant"


@app.get("/api/t/{tenant_id}/excel/template")
def excel_template(access=Depends(auth.require("viewer"))):
    return Response(excel.build_workbook(None), media_type=XLSX,
                    headers={"Content-Disposition": 'attachment; filename="mythen-vorlage.xlsx"'})


@app.get("/api/t/{tenant_id}/excel/export")
def excel_export(access=Depends(auth.require("viewer"))):
    with db.tx() as conn:
        data = json.loads(_read_dataset(conn, access.tenant_id)["data"])
    stamp = time.strftime("%Y-%m-%d")
    name = _filename_part(access.tenant["name"])
    return Response(excel.build_workbook(data), media_type=XLSX,
                    headers={"Content-Disposition": f'attachment; filename="mythen-{name}-{stamp}.xlsx"'})


@app.post("/api/t/{tenant_id}/excel/import")
async def excel_import(
    file: UploadFile = File(...),
    apply: bool = Query(False),
    version: int | None = Query(None),
    access=Depends(auth.require("editor")),
):
    content = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail=f"Die Datei ist grösser als {MAX_UPLOAD_BYTES // 1024 // 1024} MB.")
    result = excel.parse_workbook(content)
    out = {"ok": not result.errors, "errors": result.errors, "warnings": result.warnings,
           "counts": result.counts, "applied": False}
    if apply and result.data is not None:
        with db.tx() as conn:
            row = _read_dataset(conn, access.tenant_id)
            if version is not None and row["version"] != version:
                raise HTTPException(status_code=409, detail="Die Daten wurden inzwischen geändert. Bitte neu prüfen.")
            excel.keep_comments(json.loads(row["data"]), result.data)
            out["version"] = _store_dataset(
                conn, access, result.data, "excel_import",
                f"{file.filename}: " + ", ".join(f"{k}={v}" for k, v in result.counts.items()),
            )
        out["applied"] = True
    return out


# Geschäftsprozesse separat (Entscheid 10.12.2026): eigene Excel-Datei nur mit dem Blatt "Prozesse". Der Import
# ersetzt nur die Prozesse; Capabilities werden über ihren Namen aus den bestehenden Daten zugeordnet.
PROCESS_ONLY = ["processes"]


@app.get("/api/t/{tenant_id}/excel/processes/template")
def process_template(access=Depends(auth.require("viewer"))):
    return Response(excel.build_workbook(None, only=PROCESS_ONLY), media_type=XLSX,
                    headers={"Content-Disposition": 'attachment; filename="mythen-prozesse-vorlage.xlsx"'})


@app.get("/api/t/{tenant_id}/excel/processes/export")
def process_export(access=Depends(auth.require("viewer"))):
    with db.tx() as conn:
        data = json.loads(_read_dataset(conn, access.tenant_id)["data"])
    stamp = time.strftime("%Y-%m-%d")
    name = _filename_part(access.tenant["name"])
    return Response(excel.build_workbook(model.normalize(data), only=PROCESS_ONLY), media_type=XLSX,
                    headers={"Content-Disposition": f'attachment; filename="mythen-prozesse-{name}-{stamp}.xlsx"'})


@app.post("/api/t/{tenant_id}/excel/processes/import")
async def process_import(
    file: UploadFile = File(...),
    apply: bool = Query(False),
    version: int | None = Query(None),
    access=Depends(auth.require("editor")),
):
    content = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail=f"Die Datei ist grösser als {MAX_UPLOAD_BYTES // 1024 // 1024} MB.")
    with db.tx() as conn:
        checked = _read_dataset(conn, access.tenant_id)
    current = json.loads(checked["data"])
    result = excel.parse_workbook(content, only=PROCESS_ONLY, base=current)
    out = {"ok": not result.errors, "errors": result.errors, "warnings": result.warnings,
           "counts": result.counts, "applied": False}
    if apply and result.data is not None:
        with db.tx() as conn:
            row = _read_dataset(conn, access.tenant_id)
            # Teil-Import baut auf dem geprüften Stand auf: hat sich inzwischen etwas geändert, neu prüfen lassen.
            if row["version"] != checked["version"] or (version is not None and row["version"] != version):
                raise HTTPException(status_code=409, detail="Die Daten wurden inzwischen geändert. Bitte neu prüfen.")
            excel.keep_comments(current, result.data)
            out["version"] = _store_dataset(
                conn, access, result.data, "excel_import",
                f"{file.filename} (nur Prozesse): {result.counts.get('processes', 0)} Prozesse",
            )
        out["applied"] = True
    return out


# ---------------------------------------------------------------- history (tenant admin)

@app.get("/api/t/{tenant_id}/history")
def history(access=Depends(auth.require("admin"))):
    with db.tx() as conn:
        rows = conn.execute(
            "SELECT id, ts, version, updated_by, replaced_by, action FROM dataset_history "
            "WHERE tenant_id = ? ORDER BY id DESC", (access.tenant_id,)
        ).fetchall()
    return [dict(r) for r in rows]


@app.post("/api/t/{tenant_id}/history/{history_id}/restore")
def restore(history_id: int, access=Depends(auth.require("admin"))):
    with db.tx() as conn:
        row = conn.execute("SELECT * FROM dataset_history WHERE id = ? AND tenant_id = ?",
                           (history_id, access.tenant_id)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Stand nicht gefunden.")
        version = _store_dataset(conn, access, json.loads(row["data"]), "restored", f"Stand Version {row['version']}")
    return {"version": version}


@app.get("/api/t/{tenant_id}/audit")
def tenant_audit(limit: int = Query(200, ge=1, le=1000), access=Depends(auth.require("admin"))):
    with db.tx() as conn:
        rows = conn.execute("SELECT ts, username, action, detail FROM audit WHERE tenant_id = ? "
                            "ORDER BY id DESC LIMIT ?", (access.tenant_id, limit)).fetchall()
    return [dict(r) for r in rows]


# ---------------------------------------------------------------- users of a tenant (tenant admin)

USERNAME_PATTERN = r"^[A-Za-z0-9._@-]+$"


class UserIn(BaseModel):
    username: str = Field(min_length=2, max_length=60, pattern=USERNAME_PATTERN)
    role: str


class UserPatch(BaseModel):
    role: str | None = None
    active: bool | None = None
    resetPassword: bool = False


def _check_role(role: str) -> None:
    if role not in auth.ROLES:
        raise HTTPException(status_code=422, detail="Unbekannte Rolle.")


def _can_manage_account(conn, caller, target) -> bool:
    """Password reset and locking act on the whole account. A tenant admin may do that only for accounts that
    belong to no tenant where the caller is not admin - otherwise they could take over access to other tenants."""
    if caller["is_superadmin"]:
        return True
    if target["is_superadmin"]:
        return False
    for m in conn.execute("SELECT tenant_id FROM memberships WHERE user_id = ?", (target["id"],)):
        if auth.tenant_role(conn, caller, m["tenant_id"]) != "admin":
            return False
    return True


def _other_admins(conn, tenant_id: int, excluding: int) -> int:
    return conn.execute(
        "SELECT COUNT(*) FROM memberships m JOIN users u ON u.id = m.user_id "
        "WHERE m.tenant_id = ? AND m.role = 'admin' AND u.active = 1 AND u.id != ?", (tenant_id, excluding)
    ).fetchone()[0]


def _member(conn, tenant_id: int, user_id: int):
    row = conn.execute(
        "SELECT u.*, m.role AS member_role FROM users u JOIN memberships m ON m.user_id = u.id "
        "WHERE m.tenant_id = ? AND u.id = ?", (tenant_id, user_id)
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Benutzer nicht gefunden.")
    return row


def _member_out(row, extra: dict | None = None) -> dict:
    return {**auth.public_user(row), "role": row["member_role"], **(extra or {})}


@app.get("/api/t/{tenant_id}/users")
def list_users(access=Depends(auth.require("admin"))):
    with db.tx() as conn:
        rows = conn.execute(
            "SELECT u.*, m.role AS member_role FROM users u JOIN memberships m ON m.user_id = u.id "
            "WHERE m.tenant_id = ? ORDER BY u.username COLLATE NOCASE", (access.tenant_id,)
        ).fetchall()
        out = [_member_out(r, {"canManageAccount": _can_manage_account(conn, access.user, r)}) for r in rows]
        # System admins see every tenant; list them too, so no account seems to be missing.
        members = {r["id"] for r in rows}
        for r in conn.execute("SELECT * FROM users WHERE is_superadmin = 1 ORDER BY username COLLATE NOCASE"):
            if r["id"] not in members:
                out.append({"id": r["id"], "username": r["username"], "isSuperadmin": True, "active": bool(r["active"]),
                            "role": None, "systemAdminOnly": True, "canManageAccount": False})
        return out


@app.post("/api/t/{tenant_id}/users", status_code=201)
def create_user(body: UserIn, access=Depends(auth.require("admin"))):
    _check_role(body.role)
    tid = access.tenant_id
    with db.tx() as conn:
        existing = conn.execute("SELECT * FROM users WHERE username = ?", (body.username,)).fetchone()
        extra = {}
        if existing is not None:
            # Only a system admin may add an existing account to another tenant.
            if not access.user["is_superadmin"]:
                raise HTTPException(status_code=409, detail="Diesen Benutzernamen gibt es schon.")
            if conn.execute("SELECT 1 FROM memberships WHERE user_id = ? AND tenant_id = ?",
                            (existing["id"], tid)).fetchone():
                raise HTTPException(status_code=409, detail="Der Benutzer gehört schon zu diesem Mandanten.")
            user_id = existing["id"]
        elif auth.sso():
            # Databricks: Konto im Voraus anlegen (E-Mail wie in Entra ID), Anmeldung später über SSO.
            user_id = conn.execute(
                "INSERT INTO users (username, password_hash, is_superadmin, must_change_password, active, created_at) "
                "VALUES (?, ?, 0, 0, 1, ?)",
                (body.username.strip().lower(), auth.SSO_PASSWORD_HASH, time.time()),
            ).lastrowid
        else:
            password = auth.generate_password()
            user_id = conn.execute(
                "INSERT INTO users (username, password_hash, is_superadmin, must_change_password, active, created_at) "
                "VALUES (?, ?, 0, 1, 1, ?)",
                (body.username, auth.hash_password(password), time.time()),
            ).lastrowid
            # The one-time password is shown once to the admin and must be changed at the first login.
            extra["oneTimePassword"] = password
        conn.execute("INSERT INTO memberships (user_id, tenant_id, role) VALUES (?, ?, ?)", (user_id, tid, body.role))
        db.audit(conn, access.username, "user_created" if existing is None else "member_added",
                 f"{body.username} ({body.role})", tid)
        return _member_out(_member(conn, tid, user_id), extra)


@app.patch("/api/t/{tenant_id}/users/{user_id}")
def update_user(user_id: int, body: UserPatch, access=Depends(auth.require("admin"))):
    tid = access.tenant_id
    out = {}
    with db.tx() as conn:
        target = _member(conn, tid, user_id)
        if user_id == access.user["id"] and (body.role is not None or body.active is False):
            raise HTTPException(status_code=400, detail="Die eigene Rolle oder Sperre kann man nicht selbst ändern.")
        demotes = (body.role is not None and body.role != "admin") or body.active is False
        if target["member_role"] == "admin" and demotes and _other_admins(conn, tid, user_id) == 0 \
                and not access.user["is_superadmin"]:
            raise HTTPException(status_code=400, detail="Es muss mindestens ein aktiver Admin im Mandanten bleiben.")
        if (body.active is not None or body.resetPassword) and not _can_manage_account(conn, access.user, target):
            raise HTTPException(status_code=403, detail="Dieses Konto gehört auch zu anderen Mandanten. "
                                                        "Sperren oder Passwort zurücksetzen kann nur ein Systemadmin.")
        if body.role is not None:
            _check_role(body.role)
            conn.execute("UPDATE memberships SET role = ? WHERE user_id = ? AND tenant_id = ?", (body.role, user_id, tid))
        if body.active is not None:
            conn.execute("UPDATE users SET active = ? WHERE id = ?", (int(body.active), user_id))
            if not body.active:
                auth.delete_user_sessions(conn, user_id)
        if body.resetPassword and auth.sso():
            raise HTTPException(status_code=400, detail="Passwörter verwaltet Entra ID (Anmeldung über Databricks).")
        if body.resetPassword:
            password = auth.generate_password()
            conn.execute("UPDATE users SET password_hash = ?, must_change_password = 1 WHERE id = ?",
                         (auth.hash_password(password), user_id))
            auth.delete_user_sessions(conn, user_id)
            out["oneTimePassword"] = password
        db.audit(conn, access.username, "user_updated",
                 f"{target['username']}: " + json.dumps(body.model_dump(exclude_none=True)), tid)
        return _member_out(_member(conn, tid, user_id), out)


@app.delete("/api/t/{tenant_id}/users/{user_id}")
def remove_user(user_id: int, access=Depends(auth.require("admin"))):
    tid = access.tenant_id
    if user_id == access.user["id"]:
        raise HTTPException(status_code=400, detail="Man kann sich nicht selbst entfernen.")
    with db.tx() as conn:
        target = _member(conn, tid, user_id)
        if target["member_role"] == "admin" and _other_admins(conn, tid, user_id) == 0 \
                and not access.user["is_superadmin"]:
            raise HTTPException(status_code=400, detail="Es muss mindestens ein aktiver Admin im Mandanten bleiben.")
        conn.execute("DELETE FROM memberships WHERE user_id = ? AND tenant_id = ?", (user_id, tid))
        db.audit(conn, access.username, "user_removed", target["username"], tid)
    return {"ok": True}


# ---------------------------------------------------------------- all accounts (system admin)

class AccountPatch(BaseModel):
    isSuperadmin: bool | None = None
    active: bool | None = None
    resetPassword: bool = False


@app.get("/api/admin/users")
def all_users(user=Depends(auth.require_superadmin)):
    with db.tx() as conn:
        rows = conn.execute("SELECT * FROM users ORDER BY username COLLATE NOCASE").fetchall()
        out = []
        for r in rows:
            tenants = conn.execute(
                "SELECT t.id, t.name, m.role FROM memberships m JOIN tenants t ON t.id = m.tenant_id "
                "WHERE m.user_id = ? ORDER BY t.name COLLATE NOCASE", (r["id"],)
            ).fetchall()
            out.append({**auth.public_user(r), "tenants": [dict(t) for t in tenants]})
    return out


class AccountIn(BaseModel):
    username: str = Field(min_length=2, max_length=60, pattern=USERNAME_PATTERN)
    role: str | None = None  # 'admin' ohne Mandanten = Systemadmin (alle Mandanten)
    systemAdmin: bool = False
    tenants: dict[int, str] = Field(default_factory=dict)  # Mandant-ID -> Rolle


class MembershipIn(BaseModel):
    role: str


def _tenant_list(conn, user_id: int) -> list[dict]:
    return [dict(t) for t in conn.execute(
        "SELECT t.id, t.name, m.role FROM memberships m JOIN tenants t ON t.id = m.tenant_id "
        "WHERE m.user_id = ? ORDER BY t.name COLLATE NOCASE", (user_id,))]


@app.post("/api/admin/users", status_code=201)
def create_account(body: AccountIn, user=Depends(auth.require_superadmin)):
    """New account: system admin (all tenants) and/or member of the given tenants with a role each."""
    system_admin = body.systemAdmin or (body.role == "admin" and not body.tenants)
    if not system_admin and not body.tenants:
        raise HTTPException(status_code=422, detail="Wähle mindestens einen Mandanten oder Systemadmin.")
    for role in body.tenants.values():
        _check_role(role)
    password = None if auth.sso() else auth.generate_password()
    username = body.username.strip().lower() if auth.sso() else body.username
    with db.tx() as conn:
        if conn.execute("SELECT 1 FROM users WHERE username = ?", (username,)).fetchone():
            raise HTTPException(status_code=409, detail="Diesen Benutzernamen gibt es schon.")
        known = {r["id"] for r in conn.execute("SELECT id FROM tenants")}
        if any(tid not in known for tid in body.tenants):
            raise HTTPException(status_code=404, detail="Mandant nicht gefunden.")
        uid = conn.execute(
            "INSERT INTO users (username, password_hash, is_superadmin, must_change_password, active, created_at) "
            "VALUES (?, ?, ?, ?, 1, ?)",
            (username, auth.hash_password(password) if password else auth.SSO_PASSWORD_HASH, int(system_admin),
             int(password is not None), time.time())
        ).lastrowid
        for tid, role in body.tenants.items():
            conn.execute("INSERT INTO memberships (user_id, tenant_id, role) VALUES (?, ?, ?)", (uid, tid, role))
        db.audit(conn, user["username"], "superadmin_created" if system_admin else "user_created",
                 username + (f" ({len(body.tenants)} Mandanten)" if body.tenants else ""))
        row = conn.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
        tenants = _tenant_list(conn, uid)
    out = {**auth.public_user(row), "tenants": tenants}
    if password:
        out["oneTimePassword"] = password
    return out


@app.put("/api/admin/users/{user_id}/tenants/{tenant_id}")
def set_membership(user_id: int, tenant_id: int, body: MembershipIn, user=Depends(auth.require_superadmin)):
    """Give an account access to a tenant (or change its role there)."""
    _check_role(body.role)
    with db.tx() as conn:
        target = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        tenant = conn.execute("SELECT * FROM tenants WHERE id = ?", (tenant_id,)).fetchone()
        if target is None or tenant is None:
            raise HTTPException(status_code=404, detail="Benutzer oder Mandant nicht gefunden.")
        existed = conn.execute("SELECT role FROM memberships WHERE user_id = ? AND tenant_id = ?",
                               (user_id, tenant_id)).fetchone()
        if existed is None:
            conn.execute("INSERT INTO memberships (user_id, tenant_id, role) VALUES (?, ?, ?)", (user_id, tenant_id, body.role))
            db.audit(conn, user["username"], "member_added", f"{target['username']} ({body.role})", tenant_id)
        elif existed["role"] != body.role:
            conn.execute("UPDATE memberships SET role = ? WHERE user_id = ? AND tenant_id = ?", (body.role, user_id, tenant_id))
            db.audit(conn, user["username"], "user_updated", f"{target['username']}: Rolle {body.role}", tenant_id)
        return {**auth.public_user(target), "tenants": _tenant_list(conn, user_id)}


@app.delete("/api/admin/users/{user_id}/tenants/{tenant_id}")
def remove_membership(user_id: int, tenant_id: int, user=Depends(auth.require_superadmin)):
    """Take away an account's access to a tenant. The account itself stays."""
    with db.tx() as conn:
        target = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        if target is None or conn.execute("SELECT 1 FROM memberships WHERE user_id = ? AND tenant_id = ?",
                                          (user_id, tenant_id)).fetchone() is None:
            raise HTTPException(status_code=404, detail="Zugriff nicht gefunden.")
        conn.execute("DELETE FROM memberships WHERE user_id = ? AND tenant_id = ?", (user_id, tenant_id))
        db.audit(conn, user["username"], "user_removed", target["username"], tenant_id)
        return {**auth.public_user(target), "tenants": _tenant_list(conn, user_id)}


@app.patch("/api/admin/users/{user_id}")
def update_account(user_id: int, body: AccountPatch, user=Depends(auth.require_superadmin)):
    out = {}
    with db.tx() as conn:
        target = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        if target is None:
            raise HTTPException(status_code=404, detail="Benutzer nicht gefunden.")
        if user_id == user["id"] and (body.isSuperadmin is False or body.active is False):
            raise HTTPException(status_code=400, detail="Das eigene Konto kann man nicht selbst herabstufen oder sperren.")
        if body.isSuperadmin is not None:
            conn.execute("UPDATE users SET is_superadmin = ? WHERE id = ?", (int(body.isSuperadmin), user_id))
        if body.active is not None:
            conn.execute("UPDATE users SET active = ? WHERE id = ?", (int(body.active), user_id))
            if not body.active:
                auth.delete_user_sessions(conn, user_id)
        if body.resetPassword and auth.sso():
            raise HTTPException(status_code=400, detail="Passwörter verwaltet Entra ID (Anmeldung über Databricks).")
        if body.resetPassword:
            password = auth.generate_password()
            conn.execute("UPDATE users SET password_hash = ?, must_change_password = 1 WHERE id = ?",
                         (auth.hash_password(password), user_id))
            auth.delete_user_sessions(conn, user_id)
            out["oneTimePassword"] = password
        db.audit(conn, user["username"], "account_updated",
                 f"{target['username']}: " + json.dumps(body.model_dump(exclude_none=True)))
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    return {**auth.public_user(row), **out}


@app.get("/api/admin/backups")
def list_backups(user=Depends(auth.require_superadmin)):
    """Nur die Liste (Name, Art, Grösse, Zeit). Herunterladen und Zurückholen bewusst nicht über das Web,
    weil eine Sicherung alle Konten enthält: Zurückholen über `python -m app.cli restore` auf dem Server."""
    if db.backend() != "sqlite":
        return {"dir": "", "backups": [], "managed": "Lakebase (Point-in-Time-Restore)"}
    return {"dir": str(backup.backup_dir()), "backups": backup.list_backups()}


@app.post("/api/admin/backups", status_code=201)
def create_backup(user=Depends(auth.require_superadmin)):
    path = backup.create("manuell", time.strftime("%Y-%m-%d-%H%M%S"))
    with db.tx() as conn:
        db.audit(conn, user["username"], "backup_created", path.name if path else "")
    return {"name": path.name if path else None}


MAX_IMPORT_BYTES = int(os.environ.get("MYTHEN_MAX_IMPORT_MB", "200")) * 1024 * 1024


@app.post("/api/admin/import-sqlite")
async def import_sqlite(file: UploadFile = File(...), mapping: str = Form("", max_length=20000),
                        user=Depends(auth.require_superadmin)):
    """Umzug (z. B. auf Azure Databricks): SQLite-Sicherung von agadi.ch hochladen; ersetzt alles, aber nur in einer
    unberührten Installation. Danach gelten die Konten und Rollen aus der Sicherung."""
    try:
        names = migrate.parse_mapping(mapping)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "quelle.db"
        size = 0
        with path.open("wb") as out:
            while chunk := await file.read(1024 * 1024):
                size += len(chunk)
                if size > MAX_IMPORT_BYTES:
                    raise HTTPException(status_code=413, detail="Die Sicherung ist zu gross.")
                out.write(chunk)
        try:
            counts = await asyncio.to_thread(migrate.import_sqlite, path, names, by=user["username"])
        except PermissionError as exc:
            raise HTTPException(status_code=409, detail=str(exc))
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc))
    return counts


@app.get("/api/admin/release")
def release_status(user=Depends(auth.require_superadmin)):
    return release.status(ENV_LABEL)


@app.post("/api/admin/release", status_code=202)
def release_start(user=Depends(auth.require_superadmin)):
    """Testumgebung → Produktion: startet in GitHub den Ablauf «Freigabe» (prüft, merged, rollt aus)."""
    st = release.status(ENV_LABEL)
    if not st["available"]:
        raise HTTPException(409, st["reason"])
    try:
        release.dispatch(user["username"])
    except ValueError as err:
        raise HTTPException(409, str(err)) from err
    with db.tx() as conn:
        db.audit(conn, user["username"], "release_requested", st["commit"])
    return {"started": True, "commit": st["commit"], "actionsUrl": st["actionsUrl"]}


@app.get("/api/admin/audit")
def audit_log(limit: int = Query(200, ge=1, le=1000), user=Depends(auth.require_superadmin)):
    with db.tx() as conn:
        rows = conn.execute(
            "SELECT a.ts, a.username, a.action, a.detail, t.name AS tenant FROM audit a "
            "LEFT JOIN tenants t ON t.id = a.tenant_id ORDER BY a.id DESC LIMIT ?", (limit,)
        ).fetchall()
    return [dict(r) for r in rows]


# ---------------------------------------------------------------- browser app

@app.get("/")
def index():
    return FileResponse(WEB_DIR / "index.html", headers={"Cache-Control": "no-cache"})


app.mount("/", StaticFiles(directory=WEB_DIR), name="web")
