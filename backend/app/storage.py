"""One transactional document per move. Labels contain only public delivery details."""

import json
import os
import secrets
import sqlite3
import time
from contextlib import closing
from contextvars import ContextVar
from hashlib import sha256
from pathlib import Path
from uuid import uuid4

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field

router = APIRouter(prefix="/api")
current = ContextVar("move")
hasher = PasswordHasher()
ttl = 14 * 86400
public_url = os.getenv("PUBLIC_URL", "http://localhost:5173").rstrip("/")


def connect():
    path = Path(os.getenv("RELOVIO_DB", "data/relovio.sqlite3"))
    path.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(path, timeout=10, check_same_thread=False)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys=ON")
    return db


def init():
    with closing(connect()) as db:
        db.executescript("""
        PRAGMA journal_mode=WAL;
        CREATE TABLE IF NOT EXISTS users(login TEXT PRIMARY KEY, password TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, login TEXT REFERENCES users(login), expires INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS moves(id TEXT PRIMARY KEY, owner TEXT REFERENCES users(login), name TEXT NOT NULL, data TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS by_owner ON moves(owner);
        CREATE TABLE IF NOT EXISTS labels(token TEXT PRIMARY KEY, move TEXT REFERENCES moves(id) ON DELETE CASCADE, info TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS by_move ON labels(move);
        """)


def transaction(request: Request):
    with closing(connect()) as db, db:
        db.execute("BEGIN" if request.method == "GET" else "BEGIN IMMEDIATE")
        yield db


DB = Depends(transaction, scope="function")


def digest(value):
    return sha256(value.encode()).hexdigest()


def account(request: Request, db=DB):
    row = db.execute(
        "SELECT login FROM sessions WHERE token=? AND expires>?",
        (digest(request.cookies.get("session", "")), time.time()),
    ).fetchone()
    if not row:
        raise HTTPException(401, "Войдите в аккаунт")
    return row["login"]


User = Depends(account, scope="function")


class Credentials(BaseModel):
    login: str = Field(pattern=r"^[a-zA-Z0-9_.-]{3,48}$")
    password: str = Field(min_length=10, max_length=128)


@router.post("/register", status_code=201)
@router.post("/login")
def sign_in(payload: Credentials, request: Request, response: Response, db=DB):
    login = payload.login.lower()
    if request.url.path.endswith("/register"):
        if db.execute("SELECT 1 FROM users WHERE login=?", (login,)).fetchone():
            raise HTTPException(409, "Этот логин уже занят")
        db.execute(
            "INSERT INTO users VALUES (?,?)", (login, hasher.hash(payload.password))
        )
    else:
        row = db.execute(
            "SELECT password FROM users WHERE login=?", (login,)
        ).fetchone()
        try:
            if not row:
                raise VerifyMismatchError()
            hasher.verify(row[0], payload.password)
        except VerifyMismatchError:
            raise HTTPException(401, "Проверьте логин и пароль")
    token = secrets.token_urlsafe(32)
    db.execute(
        "DELETE FROM sessions WHERE expires<=? OR token=?",
        (time.time(), digest(request.cookies.get("session", ""))),
    )
    db.execute(
        "INSERT INTO sessions VALUES (?,?,?)",
        (digest(token), login, int(time.time()) + ttl),
    )
    response.set_cookie(
        "session",
        token,
        max_age=ttl,
        httponly=True,
        samesite="lax",
        secure=public_url.startswith("https://"),
    )
    return {"login": login}


@router.post("/logout")
def logout(request: Request, response: Response, db=DB):
    db.execute(
        "DELETE FROM sessions WHERE token=?",
        (digest(request.cookies.get("session", "")),),
    )
    response.delete_cookie("session")
    return {"ok": True}


@router.get("/me")
def me(login=User):
    return {"login": login}


@router.get("/sets")
def list_moves(login=User, db=DB):
    return [
        dict(row)
        for row in db.execute(
            "SELECT id,name FROM moves WHERE owner=? ORDER BY rowid DESC", (login,)
        )
    ]


@router.delete("/sets/{move_id}")
def delete_move(move_id: str, login=User, db=DB):
    if not db.execute(
        "DELETE FROM moves WHERE id=? AND owner=?", (move_id, login)
    ).rowcount:
        raise HTTPException(404, "Переезд не найден")
    return {
        "ok": True,
        "active_set_id": next((m["id"] for m in list_moves(login, db)), ""),
    }


def save(db, move):
    db.execute(
        "UPDATE moves SET data=? WHERE id=?",
        (json.dumps(move, ensure_ascii=False), move["id"]),
    )
    db.execute("DELETE FROM labels WHERE move=?", (move["id"],))
    fragile = {i["box_id"] for i in move["items"] if i["fragile"]}
    for box in move["boxes"]:
        info = {
            "room": box["room"],
            "number": box["number"],
            "fragile": box["id"] in fragile,
            "status": box["status"],
        }
        db.execute(
            "INSERT INTO labels VALUES (?,?,?)",
            (box["qr_token"], move["id"], json.dumps(info)),
        )


def insert(db, login, move):
    move["id"] = str(uuid4())
    db.execute(
        "INSERT INTO moves VALUES (?,?,?,?)", (move["id"], login, move["name"], "{}")
    )
    save(db, move)
    return {"id": move["id"], "name": move["name"]}


@router.get("/labels/{token}")
def label(token: str, db=DB):
    row = db.execute("SELECT info FROM labels WHERE token=?", (token,)).fetchone()
    if not row:
        raise HTTPException(404, "Этикетка недействительна")
    return json.loads(row[0])


async def selected(request: Request, login=User, db=DB):
    move_id = request.headers.get("X-Set-Id") or request.query_params.get("move")
    row = db.execute(
        "SELECT data FROM moves WHERE owner=? AND id=?", (login, move_id)
    ).fetchone()
    if not row:
        raise HTTPException(404, "Переезд не найден")
    move = json.loads(row[0])
    token = current.set(move)
    try:
        yield move
        if request.method != "GET":
            save(db, move)
    finally:
        current.reset(token)
