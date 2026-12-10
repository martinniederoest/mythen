"""MythenApp server: serves the browser app (web/) and its API.

Runs at the root of its own address (e.g. http://localhost:8642 on the Mac mini). Behind Caddy on agadi.ch it is
mounted at /mythen with the prefix stripped (handle_path); MYTHEN_BASE_PATH=/mythen limits the login cookie to it.
"""
from __future__ import annotations

import json
import os
import time
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import Depends, FastAPI, File, HTTPException, Query, Request, Response, UploadFile
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import auth, db, excel, model

WEB_DIR = Path(os.environ.get("MYTHEN_WEB_DIR", Path(__file__).resolve().parent.parent / "web"))
BASE_PATH = os.environ.get("MYTHEN_BASE_PATH", "").rstrip("/")
COOKIE_SECURE = os.environ.get("MYTHEN_COOKIE_SECURE", "true").lower() != "false"
MAX_UPLOAD_BYTES = int(os.environ.get("MYTHEN_MAX_UPLOAD_MB", "10")) * 1024 * 1024
HISTORY_KEEP = 50
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"



@asynccontextmanager
async def lifespan(_app):
    db.init()
    yield


app = FastAPI(title="MythenApp", docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)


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
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    else:
        # Always revalidate the app files so a new version is picked up right after a deploy.
        response.headers.setdefault("Cache-Control", "no-cache")
    return response


# ---------------------------------------------------------------- health + session

@app.get("/healthz")
def healthz():
    with db.tx() as conn:
        conn.execute("SELECT 1").fetchone()
    return {"status": "ok"}


class LoginIn(BaseModel):
    username: str = Field(min_length=1, max_length=100)
    password: str = Field(min_length=1, max_length=200)


@app.post("/api/login")
def login(body: LoginIn, response: Response):
    username = body.username.strip()
    if auth.is_throttled(username):
        raise HTTPException(status_code=429, detail="Zu viele Fehlversuche. Bitte in 15 Minuten nochmals versuchen.")
    user = auth.authenticate(username, body.password)
    if user is None:
        auth.record_fail(username)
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
    return auth.public_user(user)


class PasswordIn(BaseModel):
    current: str = Field(max_length=200)
    new: str = Field(max_length=200)


@app.post("/api/me/password")
def change_password(body: PasswordIn, request: Request, user=Depends(auth.current_user)):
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


# ---------------------------------------------------------------- dataset

def _read_dataset(conn):
    row = conn.execute("SELECT * FROM dataset WHERE id = 1").fetchone()
    return row


def _store_dataset(conn, data: dict, username: str, action: str, detail: str = "") -> int:
    row = _read_dataset(conn)
    conn.execute(
        "INSERT INTO dataset_history (ts, version, data, updated_by, replaced_by, action) VALUES (?, ?, ?, ?, ?, ?)",
        (time.time(), row["version"], row["data"], row["updated_by"], username, action),
    )
    conn.execute(
        "DELETE FROM dataset_history WHERE id NOT IN (SELECT id FROM dataset_history ORDER BY id DESC LIMIT ?)",
        (HISTORY_KEEP,),
    )
    new_version = row["version"] + 1
    conn.execute(
        "UPDATE dataset SET data = ?, version = ?, updated_at = ?, updated_by = ? WHERE id = 1",
        (json.dumps(data, ensure_ascii=False), new_version, time.time(), username),
    )
    db.audit(conn, username, action, detail)
    return new_version


@app.get("/api/data")
def get_data(user=Depends(auth.require("viewer"))):
    with db.tx() as conn:
        row = _read_dataset(conn)
    return {"version": row["version"], "updatedAt": row["updated_at"], "updatedBy": row["updated_by"],
            "data": json.loads(row["data"])}


class DataIn(BaseModel):
    version: int
    data: dict


@app.put("/api/data")
async def put_data(request: Request, user=Depends(auth.require("editor"))):
    raw = await request.body()
    if len(raw) > model.MAX_DATASET_BYTES:
        raise HTTPException(status_code=413, detail="Die Daten sind zu gross.")
    try:
        body = DataIn.model_validate_json(raw)
    except Exception:
        raise HTTPException(status_code=422, detail="Ungültige Daten.")
    errors = model.check_dataset(body.data)
    if errors:
        raise HTTPException(status_code=422, detail="; ".join(errors[:5]))
    with db.tx() as conn:
        row = _read_dataset(conn)
        if row["version"] != body.version:
            raise HTTPException(
                status_code=409,
                detail=f"Die Daten wurden inzwischen von {row['updated_by'] or 'jemand anderem'} geändert. "
                       "Bitte Seite neu laden.",
            )
        version = _store_dataset(conn, body.data, user["username"], "data_saved")
    return {"version": version}


# ---------------------------------------------------------------- Excel

@app.get("/api/excel/template")
def excel_template(user=Depends(auth.require("viewer"))):
    return Response(excel.build_workbook(None), media_type=XLSX,
                    headers={"Content-Disposition": 'attachment; filename="mythen-vorlage.xlsx"'})


@app.get("/api/excel/export")
def excel_export(user=Depends(auth.require("viewer"))):
    with db.tx() as conn:
        data = json.loads(_read_dataset(conn)["data"])
    stamp = time.strftime("%Y-%m-%d")
    return Response(excel.build_workbook(data), media_type=XLSX,
                    headers={"Content-Disposition": f'attachment; filename="mythen-daten-{stamp}.xlsx"'})


@app.post("/api/excel/import")
async def excel_import(
    file: UploadFile = File(...),
    apply: bool = Query(False),
    version: int | None = Query(None),
    user=Depends(auth.require("editor")),
):
    content = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail=f"Die Datei ist grösser als {MAX_UPLOAD_BYTES // 1024 // 1024} MB.")
    result = excel.parse_workbook(content)
    out = {"ok": not result.errors, "errors": result.errors, "warnings": result.warnings,
           "counts": result.counts, "applied": False}
    if apply and result.data is not None:
        with db.tx() as conn:
            row = _read_dataset(conn)
            if version is not None and row["version"] != version:
                raise HTTPException(status_code=409, detail="Die Daten wurden inzwischen geändert. Bitte neu prüfen.")
            out["version"] = _store_dataset(
                conn, result.data, user["username"], "excel_import",
                f"{file.filename}: " + ", ".join(f"{k}={v}" for k, v in result.counts.items()),
            )
        out["applied"] = True
    return out


# ---------------------------------------------------------------- history (admin)

@app.get("/api/history")
def history(user=Depends(auth.require("admin"))):
    with db.tx() as conn:
        rows = conn.execute(
            "SELECT id, ts, version, updated_by, replaced_by, action FROM dataset_history ORDER BY id DESC"
        ).fetchall()
    return [dict(r) for r in rows]


@app.post("/api/history/{history_id}/restore")
def restore(history_id: int, user=Depends(auth.require("admin"))):
    with db.tx() as conn:
        row = conn.execute("SELECT * FROM dataset_history WHERE id = ?", (history_id,)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Stand nicht gefunden.")
        version = _store_dataset(conn, json.loads(row["data"]), user["username"], "restored",
                                 f"Stand Version {row['version']}")
    return {"version": version}


# ---------------------------------------------------------------- users (admin)

class UserIn(BaseModel):
    username: str = Field(min_length=2, max_length=60, pattern=r"^[A-Za-z0-9._@-]+$")
    role: str


class UserPatch(BaseModel):
    role: str | None = None
    active: bool | None = None
    resetPassword: bool = False


def _check_role(role: str) -> None:
    if role not in auth.ROLES:
        raise HTTPException(status_code=422, detail="Unbekannte Rolle.")


def _admins_left(conn, excluding: int) -> int:
    return conn.execute(
        "SELECT COUNT(*) FROM users WHERE role = 'admin' AND active = 1 AND id != ?", (excluding,)
    ).fetchone()[0]


@app.get("/api/users")
def list_users(user=Depends(auth.require("admin"))):
    with db.tx() as conn:
        rows = conn.execute("SELECT * FROM users ORDER BY username COLLATE NOCASE").fetchall()
    return [auth.public_user(r) for r in rows]


@app.post("/api/users", status_code=201)
def create_user(body: UserIn, user=Depends(auth.require("admin"))):
    _check_role(body.role)
    password = auth.generate_password()
    with db.tx() as conn:
        if conn.execute("SELECT 1 FROM users WHERE username = ?", (body.username,)).fetchone():
            raise HTTPException(status_code=409, detail="Diesen Benutzernamen gibt es schon.")
        cur = conn.execute(
            "INSERT INTO users (username, password_hash, role, must_change_password, active, created_at) "
            "VALUES (?, ?, ?, 1, 1, ?)",
            (body.username, auth.hash_password(password), body.role, time.time()),
        )
        db.audit(conn, user["username"], "user_created", f"{body.username} ({body.role})")
        row = conn.execute("SELECT * FROM users WHERE id = ?", (cur.lastrowid,)).fetchone()
    # The one-time password is shown once to the admin and must be changed at the first login.
    return {**auth.public_user(row), "oneTimePassword": password}


@app.patch("/api/users/{user_id}")
def update_user(user_id: int, body: UserPatch, user=Depends(auth.require("admin"))):
    out = {}
    with db.tx() as conn:
        target = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        if target is None:
            raise HTTPException(status_code=404, detail="Benutzer nicht gefunden.")
        demotes = (body.role is not None and body.role != "admin") or body.active is False
        if target["role"] == "admin" and demotes and _admins_left(conn, user_id) == 0:
            raise HTTPException(status_code=400, detail="Es muss mindestens ein aktiver Admin bleiben.")
        if body.role is not None:
            _check_role(body.role)
            conn.execute("UPDATE users SET role = ? WHERE id = ?", (body.role, user_id))
        if body.active is not None:
            conn.execute("UPDATE users SET active = ? WHERE id = ?", (int(body.active), user_id))
            if not body.active:
                auth.delete_user_sessions(conn, user_id)
        if body.resetPassword:
            password = auth.generate_password()
            conn.execute("UPDATE users SET password_hash = ?, must_change_password = 1 WHERE id = ?",
                         (auth.hash_password(password), user_id))
            auth.delete_user_sessions(conn, user_id)
            out["oneTimePassword"] = password
        db.audit(conn, user["username"], "user_updated",
                 f"{target['username']}: " + json.dumps(body.model_dump(exclude_none=True)))
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    return {**auth.public_user(row), **out}


@app.delete("/api/users/{user_id}")
def delete_user(user_id: int, user=Depends(auth.require("admin"))):
    if user_id == user["id"]:
        raise HTTPException(status_code=400, detail="Das eigene Konto kann nicht gelöscht werden.")
    with db.tx() as conn:
        target = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        if target is None:
            raise HTTPException(status_code=404, detail="Benutzer nicht gefunden.")
        if target["role"] == "admin" and _admins_left(conn, user_id) == 0:
            raise HTTPException(status_code=400, detail="Es muss mindestens ein aktiver Admin bleiben.")
        conn.execute("DELETE FROM users WHERE id = ?", (user_id,))
        db.audit(conn, user["username"], "user_deleted", target["username"])
    return {"ok": True}


@app.get("/api/audit")
def audit_log(limit: int = Query(200, ge=1, le=1000), user=Depends(auth.require("admin"))):
    with db.tx() as conn:
        rows = conn.execute("SELECT ts, username, action, detail FROM audit ORDER BY id DESC LIMIT ?",
                            (limit,)).fetchall()
    return [dict(r) for r in rows]


# ---------------------------------------------------------------- browser app

@app.get("/")
def index():
    return FileResponse(WEB_DIR / "index.html", headers={"Cache-Control": "no-cache"})


app.mount("/", StaticFiles(directory=WEB_DIR), name="web")
