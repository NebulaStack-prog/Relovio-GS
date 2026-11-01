from __future__ import annotations

from contextvars import ContextVar
from datetime import date
from enum import Enum
from typing import Any, Optional
from uuid import uuid4
import io
import json
import os
from pathlib import Path

import segno
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel, Field, field_validator

APP_DIR = Path(__file__).resolve().parent
DATA_FILE = Path(os.getenv("MOVING_APP_DATA", str(APP_DIR / "moving_data.json")))

app = FastAPI(
    title="Moving App API",
    description="API органайзера переезда NESTIMS",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class Stage(str, Enum):
    before = "before"
    moving_day = "moving_day"
    after = "after"

class TaskCreate(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    deadline: str = Field(default="", max_length=40)
    stage: Stage = Stage.before

    @field_validator("deadline")
    @classmethod
    def valid_deadline(cls, value: str) -> str:
        if value:
            try:
                date.fromisoformat(value)
            except ValueError as exc:
                raise ValueError("Дедлайн должен быть датой в формате ГГГГ-ММ-ДД") from exc
        return value

class Task(TaskCreate):
    id: str
    done: bool = False

class ItemCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    box_id: str = Field(min_length=1, max_length=80)
    room: str = Field(default="Без комнаты", max_length=80)
    fragile: bool = False
    essential: bool = False
    owner: str = Field(default="", max_length=80)
    packed: bool = False
    status: str = Field(default="Не упаковано", max_length=40)

class Item(ItemCreate):
    id: str

class BoxCreate(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    room: str = Field(default="Без комнаты", max_length=80)
    status: str = Field(default="Упаковывается", max_length=40)

class Box(BoxCreate):
    id: str
    qr_token: str = ""

class NoteCreate(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    content: str = Field(default="", max_length=3000)
    color: str = Field(default="green", max_length=20)

class Note(NoteCreate):
    id: str

class GuideCreate(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    content: str = Field(min_length=1, max_length=3000)

class Guide(GuideCreate):
    id: str

class ChecklistEntryCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    room: str = Field(default="Без комнаты", max_length=80)

class ChecklistEntry(ChecklistEntryCreate):
    id: str
    packed: bool = False
    item_id: Optional[str] = None

DEFAULT_GUIDES = [
    {"id": "g1", "title": "Вещи первой необходимости", "content": "Документы, лекарства, зарядные устройства, вода, средства гигиены и сменная одежда лучше держать отдельно."},
    {"id": "g2", "title": "Как упаковать хрупкое", "content": "Заверните каждый предмет отдельно, заполните пустоты и обозначьте коробку как хрупкую."},
    {"id": "g3", "title": "Маркировка коробок", "content": "Укажите комнату назначения и краткий список содержимого на каждой коробке."},
    {"id": "g4", "title": "Перед выездом", "content": "Проверьте шкафы, окна и показания счётчиков, если это актуально."},
]

ALLOWED_BOX_STATUSES = {
    "Упаковывается",
    "Заполнена",
    "Ждет отправки",
    "В пути",
    "Доставлено",
    "Разобрано",
}

def new_qr_token() -> str:
    return uuid4().hex[:12]

def default_data(name: str = "Мой переезд") -> dict[str, Any]:
    return {
        "name": name,
        "tasks": [
            {"id":"t1","title":"Составить список вещей","deadline":"","stage":"before","done":False},
            {"id":"t2","title":"Подготовить коробки","deadline":"","stage":"before","done":False},
            {"id":"t3","title":"Подтвердить время перевозки","deadline":"","stage":"moving_day","done":False},
            {"id":"t4","title":"Проверить все комнаты","deadline":"","stage":"after","done":False},
        ],
        "boxes": [
            {"id":"b1","name":"Кухня","room":"Кухня","status":"Упаковывается","qr_token":new_qr_token()},
            {"id":"b2","name":"Спальня","room":"Спальня","status":"Упаковывается","qr_token":new_qr_token()},
        ],
        "items": [
            {"id":"i1","name":"Любимая кружка","box_id":"b1","room":"Кухня","fragile":True,"essential":True,"owner":"","packed":False,"status":"Не упаковано"},
            {"id":"i2","name":"Тарелки","box_id":"b1","room":"Кухня","fragile":True,"essential":False,"owner":"","packed":False,"status":"Не упаковано"},
            {"id":"i3","name":"Книги","box_id":"b2","room":"Спальня","fragile":False,"essential":False,"owner":"","packed":False,"status":"Не упаковано"},
        ],
        "notes": [],
        "guides": DEFAULT_GUIDES.copy(),
        "checklist": [],
    }

def ensure_qr_tokens(state: dict[str, Any]) -> bool:
    """Догенерировать qr_token для старых коробок. Возвращает True, если что-то поменяли."""
    changed = False
    for data in state.get("sets", {}).values():
        for box in data.get("boxes", []):
            if not box.get("qr_token"):
                box["qr_token"] = new_qr_token()
                changed = True
    return changed

def load_state() -> dict[str, Any]:
    if DATA_FILE.exists():
        try:
            raw = json.loads(DATA_FILE.read_text(encoding="utf-8"))
            if isinstance(raw, dict) and raw.get("sets"):
                if ensure_qr_tokens(raw):
                    save_state(raw)
                return raw
        except (OSError, json.JSONDecodeError):
            pass
    first_id = str(uuid4())
    state = {"active_set_id": first_id, "sets": {first_id: {"id": first_id, **default_data()}}}
    save_state(state)
    return state

def save_state(state: Optional[dict[str, Any]] = None) -> None:
    current = state if state is not None else STATE
    DATA_FILE.parent.mkdir(parents=True, exist_ok=True)
    temp = DATA_FILE.with_suffix(".tmp")
    temp.write_text(json.dumps(current, ensure_ascii=False, indent=2), encoding="utf-8")
    temp.replace(DATA_FILE)

STATE = load_state()
CURRENT_SET: ContextVar[str] = ContextVar("current_set", default=STATE["active_set_id"])

def active_data() -> dict[str, Any]:
    set_id = CURRENT_SET.get()
    data = STATE["sets"].get(set_id)
    if data is None:
        raise HTTPException(status_code=404, detail="Набор переезда не найден")
    return data

class StoreList:
    def __init__(self, key: str):
        self.key = key
    def _list(self) -> list:
        return active_data()[self.key]
    def __iter__(self):
        return iter(self._list())
    def __len__(self):
        return len(self._list())
    def __getitem__(self, index):
        return self._list()[index]
    def insert(self, index, value):
        self._list().insert(index, value)
    def append(self, value):
        self._list().append(value)
    def remove(self, value):
        self._list().remove(value)
    def clear(self):
        self._list().clear()

tasks = StoreList("tasks")
boxes = StoreList("boxes")
items = StoreList("items")
notes = StoreList("notes")
guides = StoreList("guides")
checklist = StoreList("checklist")

@app.middleware("http")
async def set_context_and_persist(request: Request, call_next):
    set_id = request.headers.get("X-Set-Id") or STATE.get("active_set_id")
    if set_id not in STATE["sets"] and not request.url.path.startswith("/api/sets"):
        return await call_next(request)
    token = CURRENT_SET.set(set_id if set_id in STATE["sets"] else STATE["active_set_id"])
    try:
        response = await call_next(request)
        if request.method not in {"GET", "HEAD", "OPTIONS"} and response.status_code < 400:
            save_state()
        return response
    finally:
        CURRENT_SET.reset(token)

def find_by_id(collection, object_id: str, label: str):
    obj = next((x for x in collection if x["id"] == object_id), None)
    if obj is None:
        raise HTTPException(status_code=404, detail=f"{label} не найден(а)")
    return obj

def sync_box_status(box_id: str) -> None:
    box = next((b for b in boxes if b["id"] == box_id), None)
    if not box:
        return
    if box["status"] in {"Ждет отправки", "В пути", "Доставлено", "Разобрано"}:
        return
    box_items = [item for item in items if item["box_id"] == box_id]
    if box_items and all(item["packed"] for item in box_items):
        box["status"] = "Заполнена"
    else:
        box["status"] = "Упаковывается"

def sync_checklist() -> None:
    for item in items:
        entry = next((x for x in checklist if x.get("item_id") == item["id"]), None)
        if entry:
            entry["name"] = item["name"]
            entry["room"] = item["room"]
            entry["packed"] = item["packed"]
        else:
            checklist.insert(0, {
                "id": str(uuid4()), "name": item["name"], "room": item["room"],
                "packed": item["packed"], "item_id": item["id"],
            })

@app.get("/")
def root():
    return {"name": "Moving App API", "docs": "/docs", "status": "ok"}

@app.get("/api/sets")
def get_sets():
    return [{"id": value["id"], "name": value["name"]} for value in STATE["sets"].values()]

@app.post("/api/sets", status_code=201)
def create_set(payload: dict):
    name = str(payload.get("name", "Новый переезд")).strip()[:120] or "Новый переезд"
    new_id = str(uuid4())
    STATE["sets"][new_id] = {"id": new_id, **default_data(name)}
    save_state()
    return {"id": new_id, "name": name}

@app.delete("/api/sets/{set_id}")
def delete_set(set_id: str):
    if set_id not in STATE["sets"]:
        raise HTTPException(status_code=404, detail="Набор не найден")
    if len(STATE["sets"]) == 1:
        raise HTTPException(status_code=409, detail="Нельзя удалить последний набор")
    del STATE["sets"][set_id]
    if STATE["active_set_id"] == set_id:
        STATE["active_set_id"] = next(iter(STATE["sets"]))
    save_state()
    return {"ok": True, "active_set_id": STATE["active_set_id"]}

@app.get("/api/tasks", response_model=list[Task])
def get_tasks():
    return list(tasks)

@app.post("/api/tasks", response_model=Task, status_code=201)
def create_task(payload: TaskCreate):
    task = {"id": str(uuid4()), **payload.model_dump(), "done": False}
    tasks.insert(0, task)
    return task

@app.patch("/api/tasks/{task_id}", response_model=Task)
def update_task(task_id: str, payload: dict):
    task = find_by_id(tasks, task_id, "Задача")
    if "done" in payload:
        task["done"] = bool(payload["done"])
    if "title" in payload:
        title = str(payload["title"]).strip()
        if not title:
            raise HTTPException(status_code=422, detail="Название не может быть пустым")
        task["title"] = title[:120]
    if "deadline" in payload:
        value = str(payload["deadline"])
        if value:
            try: date.fromisoformat(value)
            except ValueError: raise HTTPException(status_code=422, detail="Дедлайн должен быть датой ГГГГ-ММ-ДД")
        task["deadline"] = value[:40]
    if "stage" in payload:
        try: task["stage"] = Stage(payload["stage"]).value
        except ValueError: raise HTTPException(status_code=422, detail="Неизвестный этап задачи")
    return task

@app.delete("/api/tasks/{task_id}")
def delete_task(task_id: str):
    tasks.remove(find_by_id(tasks, task_id, "Задача"))
    return {"ok": True}

@app.get("/api/boxes", response_model=list[Box])
def get_boxes():
    for box in boxes:
        if not box.get("qr_token"):
            box["qr_token"] = new_qr_token()
        sync_box_status(box["id"])
    return list(boxes)

@app.post("/api/boxes", response_model=Box, status_code=201)
def create_box(payload: BoxCreate):
    status = payload.status if payload.status in ALLOWED_BOX_STATUSES else "Упаковывается"
    box = {"id": str(uuid4()), **payload.model_dump(), "status": status, "qr_token": new_qr_token()}
    boxes.insert(0, box)
    return box

@app.patch("/api/boxes/{box_id}", response_model=Box)
def update_box(box_id: str, payload: dict):
    box = find_by_id(boxes, box_id, "Коробка")
    for field in ("name", "room", "status"):
        if field in payload:
            value = str(payload[field]).strip()
            if not value:
                raise HTTPException(status_code=422, detail=f"Поле {field} не может быть пустым")
            if field == "status" and value not in ALLOWED_BOX_STATUSES:
                raise HTTPException(status_code=422, detail="Недопустимый статус коробки")
            box[field] = value[:80]
    return box

@app.delete("/api/boxes/{box_id}")
def delete_box(box_id: str):
    find_by_id(boxes, box_id, "Коробка")
    for item in list(items):
        if item["box_id"] == box_id:
            items.remove(item)
    for entry in list(checklist):
        if entry.get("item_id") and not any(i["id"] == entry["item_id"] for i in items):
            checklist.remove(entry)
    boxes.remove(next(b for b in boxes if b["id"] == box_id))
    return {"ok": True}

@app.get("/api/boxes/{box_id}/qr")
def get_box_qr(box_id: str, request: Request):
    box = find_by_id(boxes, box_id, "Коробка")
    token = box.get("qr_token") or ""
    if not token:
        token = new_qr_token()
        box["qr_token"] = token

    base_url = str(request.base_url).rstrip("/")
    # Если приложение за прокси — уважаем X-Forwarded-Host / Proto.
    forwarded_host = request.headers.get("x-forwarded-host")
    forwarded_proto = request.headers.get("x-forwarded-proto")
    if forwarded_host:
        base_url = f"{forwarded_proto or request.url.scheme}://{forwarded_host}"
    url = f"{base_url}/box/{token}"

    qr = segno.make(url, error="m")
    buffer = io.BytesIO()
    qr.save(buffer, kind="svg", scale=10, border=2, xmldecl=False, svgns=True)
    return Response(content=buffer.getvalue(), media_type="image/svg+xml")

@app.get("/api/boxes/by-token/{token}", response_model=Box)
def get_box_by_token(token: str):
    for box in boxes:
        if box.get("qr_token") == token:
            return box
    raise HTTPException(status_code=404, detail="Коробка не найдена")

@app.get("/api/items", response_model=list[Item])
def get_items(q: Optional[str] = None):
    sync_checklist()
    for box in boxes:
        sync_box_status(box["id"])
    if not q:
        return list(items)
    needle = q.strip().casefold()
    return [item for item in items if needle in item["name"].casefold() or needle in item["room"].casefold()]

@app.post("/api/items", response_model=Item, status_code=201)
def create_item(payload: ItemCreate):
    if not any(box["id"] == payload.box_id for box in boxes):
        raise HTTPException(status_code=422, detail="Указанная коробка не существует")
    item = {"id": str(uuid4()), **payload.model_dump()}
    item["status"] = "Упаковано" if item["packed"] else "Не упаковано"
    items.insert(0, item)
    sync_box_status(item["box_id"])
    sync_checklist()
    return item

@app.patch("/api/items/{item_id}", response_model=Item)
def update_item(item_id: str, payload: dict):
    item = find_by_id(items, item_id, "Вещь")
    old_box = item["box_id"]
    allowed = {"name", "box_id", "room", "fragile", "essential", "owner", "packed", "status"}
    for field, value in payload.items():
        if field not in allowed:
            continue
        if field in {"name", "box_id", "room", "status", "owner"}:
            value = str(value).strip()
            if field in {"name", "box_id", "room"} and not value:
                raise HTTPException(status_code=422, detail=f"Поле {field} не может быть пустым")
            value = value[:120]
        if field == "box_id" and not any(box["id"] == value for box in boxes):
            raise HTTPException(status_code=422, detail="Указанная коробка не существует")
        if field in {"fragile", "essential", "packed"} and not isinstance(value, bool):
            raise HTTPException(status_code=422, detail=f"Поле {field} должно быть булевым")
        item[field] = value
    item["status"] = "Упаковано" if item["packed"] else "Не упаковано"
    sync_box_status(old_box)
    sync_box_status(item["box_id"])
    sync_checklist()
    return item

@app.delete("/api/items/{item_id}")
def delete_item(item_id: str):
    item = find_by_id(items, item_id, "Вещь")
    items.remove(item)
    for entry in list(checklist):
        if entry.get("item_id") == item_id:
            checklist.remove(entry)
    sync_box_status(item["box_id"])
    return {"ok": True}

@app.get("/api/notes", response_model=list[Note])
def get_notes():
    return list(notes)

@app.post("/api/notes", response_model=Note, status_code=201)
def create_note(payload: NoteCreate):
    note = {"id": str(uuid4()), **payload.model_dump()}
    notes.insert(0, note)
    return note

@app.delete("/api/notes/{note_id}")
def delete_note(note_id: str):
    notes.remove(find_by_id(notes, note_id, "Заметка"))
    return {"ok": True}

@app.get("/api/guides", response_model=list[Guide])
def get_guides():
    return list(guides)

@app.post("/api/guides", response_model=Guide, status_code=201)
def create_guide(payload: GuideCreate):
    guide = {"id": str(uuid4()), **payload.model_dump()}
    guides.insert(0, guide)
    return guide

@app.delete("/api/guides/{guide_id}")
def delete_guide(guide_id: str):
    guide = find_by_id(guides, guide_id, "Памятка")
    guides.remove(guide)
    return {"ok": True}

@app.get("/api/checklist")
def get_checklist():
    sync_checklist()
    entries = list(checklist)
    rooms = sorted({entry.get("room", "Без комнаты") for entry in entries})
    return {
        "items": entries,
        "rooms": [
            {"name": room, "items": [entry for entry in entries if entry.get("room", "Без комнаты") == room]}
            for room in rooms
        ],
        "essential_items": [
            {"id": item["id"], "name": item["name"], "packed": item["packed"]}
            for item in items if item["essential"]
        ],
    }

@app.post("/api/checklist/items", response_model=ChecklistEntry, status_code=201)
def create_checklist_entry(payload: ChecklistEntryCreate):
    entry = {"id": str(uuid4()), "name": payload.name.strip(), "room": payload.room.strip() or "Без комнаты", "packed": False, "item_id": None}
    checklist.insert(0, entry)
    return entry

@app.patch("/api/checklist/items/{entry_id}", response_model=ChecklistEntry)
def update_checklist_entry(entry_id: str, payload: dict):
    entry = find_by_id(checklist, entry_id, "Пункт чек-листа")
    if entry.get("item_id"):
        item = next((i for i in items if i["id"] == entry["item_id"]), None)
        if item:
            if "packed" in payload:
                item["packed"] = bool(payload["packed"])
                item["status"] = "Упаковано" if item["packed"] else "Не упаковано"
                sync_box_status(item["box_id"])
            sync_checklist()
            return next(x for x in checklist if x.get("item_id") == item["id"])
    if "name" in payload:
        name = str(payload["name"]).strip()
        if not name:
            raise HTTPException(status_code=422, detail="Название не может быть пустым")
        entry["name"] = name[:120]
    if "room" in payload:
        entry["room"] = str(payload["room"]).strip()[:80] or "Без комнаты"
    if "packed" in payload:
        entry["packed"] = bool(payload["packed"])
    return entry

@app.delete("/api/checklist/items/{entry_id}")
def delete_checklist_entry(entry_id: str):
    entry = find_by_id(checklist, entry_id, "Пункт чек-листа")
    if entry.get("item_id"):
        raise HTTPException(status_code=409, detail="Вещь находится в коробке и не может быть удалена из чек-листа")
    checklist.remove(entry)
    return {"ok": True}