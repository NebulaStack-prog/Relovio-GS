from __future__ import annotations

import io
from contextlib import asynccontextmanager
from datetime import date
from enum import Enum
from pathlib import Path
from typing import Any
from uuid import uuid4

import segno
from fastapi import APIRouter, Depends, FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator

from . import storage


@asynccontextmanager
async def lifespan(app):
    storage.init()
    yield


app = FastAPI(title="Relovio", version="0.2.0", lifespan=lifespan)
app.include_router(storage.router)
api = APIRouter(dependencies=[Depends(storage.selected, scope="function")])


@app.middleware("http")
async def protect(request: Request, call_next):
    if (
        request.method not in {"GET", "HEAD", "OPTIONS"}
        and request.headers.get("X-Relovio") != "1"
    ):
        return Response(status_code=403)
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


class Stage(str, Enum):
    before = "before"
    moving_day = "moving_day"
    after = "after"


class TaskCreate(BaseModel):
    title: str = Field(min_length=1, max_length=120, pattern=r"\S")
    deadline: str = Field(default="", max_length=40)
    stage: Stage = Stage.before

    @field_validator("deadline")
    @classmethod
    def valid_deadline(cls, value: str) -> str:
        if value:
            try:
                date.fromisoformat(value)
            except ValueError as exc:
                raise ValueError(
                    "Дедлайн должен быть датой в формате ГГГГ-ММ-ДД"
                ) from exc
        return value


class Task(TaskCreate):
    id: str
    done: bool = False


class ItemCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120, pattern=r"\S")
    box_id: str = Field(min_length=1, max_length=80, pattern=r"\S")
    room: str = Field(default="Без комнаты", max_length=80)
    fragile: bool = False
    essential: bool = False
    owner: str = Field(default="", max_length=80)
    packed: bool = False
    status: str = Field(default="Не упаковано", max_length=40)


class Item(ItemCreate):
    id: str


class BoxCreate(BaseModel):
    name: str = Field(min_length=1, max_length=80, pattern=r"\S")
    room: str = Field(default="Без комнаты", max_length=80)
    status: str = Field(default="Упаковывается", max_length=40)


class Box(BoxCreate):
    id: str
    qr_token: str = ""
    number: int


class NoteCreate(BaseModel):
    title: str = Field(min_length=1, max_length=120, pattern=r"\S")
    content: str = Field(default="", max_length=3000)
    color: str = Field(default="green", max_length=20)


class Note(NoteCreate):
    id: str


class GuideCreate(BaseModel):
    title: str = Field(min_length=1, max_length=120, pattern=r"\S")
    content: str = Field(min_length=1, max_length=3000)


class Guide(GuideCreate):
    id: str


class ChecklistEntryCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120, pattern=r"\S")
    room: str = Field(default="Без комнаты", max_length=80)


class ChecklistEntry(ChecklistEntryCreate):
    id: str
    packed: bool = False
    item_id: str | None = None


DEFAULT_GUIDES = [
    {
        "id": "g1",
        "title": "Вещи первой необходимости",
        "content": "Документы, лекарства, зарядные устройства, вода, средства гигиены и сменная одежда лучше держать отдельно.",
    },
    {
        "id": "g2",
        "title": "Как упаковать хрупкое",
        "content": "Заверните каждый предмет отдельно, заполните пустоты и обозначьте коробку как хрупкую.",
    },
    {
        "id": "g3",
        "title": "Маркировка коробок",
        "content": "Укажите комнату назначения и краткий список содержимого на каждой коробке.",
    },
    {
        "id": "g4",
        "title": "Перед выездом",
        "content": "Проверьте шкафы, окна и показания счётчиков, если это актуально.",
    },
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
    return uuid4().hex


def default_data(name: str = "Мой переезд") -> dict[str, Any]:
    return {
        "name": name,
        "tasks": [
            {
                "id": "t1",
                "title": "Составить список вещей",
                "deadline": "",
                "stage": "before",
                "done": False,
            },
            {
                "id": "t2",
                "title": "Подготовить коробки",
                "deadline": "",
                "stage": "before",
                "done": False,
            },
            {
                "id": "t3",
                "title": "Подтвердить время перевозки",
                "deadline": "",
                "stage": "moving_day",
                "done": False,
            },
            {
                "id": "t4",
                "title": "Проверить все комнаты",
                "deadline": "",
                "stage": "after",
                "done": False,
            },
        ],
        "boxes": [],
        "items": [],
        "next_number": 1,
        "expenses": [],
        "budget": 0,
        "day": "",
        "notes": [],
        "guides": DEFAULT_GUIDES.copy(),
        "checklist": [],
    }


active_data = storage.current.get


class Plan(BaseModel):
    budget: int = Field(default=0, ge=0, le=1000000000)
    day: date | None = None


class NewMove(Plan):
    name: str = Field(min_length=1, max_length=120, pattern=r"\S")


class Expense(BaseModel):
    title: str = Field(min_length=1, max_length=100, pattern=r"\S")
    amount: int = Field(gt=0, le=1000000000)


@app.post("/api/sets", status_code=201)
def create_set(payload: NewMove, login=storage.User, db=storage.DB):
    data = default_data(payload.name.strip())
    data.update(day=str(payload.day or ""), budget=payload.budget)
    return storage.insert(db, login, data)


@api.get("/api/overview")
def overview():
    return active_data()


@api.patch("/api/plan")
def plan(payload: Plan):
    active_data().update(day=str(payload.day or ""), budget=payload.budget)
    return {"ok": True}


@api.post("/api/expenses", status_code=201)
def expense(payload: Expense):
    entry = {"id": str(uuid4()), **payload.model_dump()}
    active_data()["expenses"].insert(0, entry)
    return entry


@api.delete("/api/expenses/{entry_id}")
def remove_expense(entry_id: str):
    rows = active_data()["expenses"]
    rows.remove(find_by_id(rows, entry_id, "Расход"))
    return {"ok": True}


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


def find_by_id(collection, object_id: str, label: str):
    obj = next((x for x in collection if x["id"] == object_id), None)
    if obj is None:
        raise HTTPException(status_code=404, detail=f"{label} не найден(а)")
    return obj


def sync_box_status(box_id: str) -> None:
    box = next((b for b in boxes if b["id"] == box_id), None)
    if not box:
        return
    box_items = [item for item in items if item["box_id"] == box_id]
    if box_items and all(item["packed"] for item in box_items):
        if box["status"] == "Упаковывается":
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
            checklist.insert(
                0,
                {
                    "id": str(uuid4()),
                    "name": item["name"],
                    "room": item["room"],
                    "packed": item["packed"],
                    "item_id": item["id"],
                },
            )


@app.get("/api/health")
def root():
    return {"service": "Relovio"}


@api.get("/api/tasks", response_model=list[Task])
def get_tasks():
    return list(tasks)


@api.post("/api/tasks", response_model=Task, status_code=201)
def create_task(payload: TaskCreate):
    task = {"id": str(uuid4()), **payload.model_dump(), "done": False}
    tasks.insert(0, task)
    return task


@api.patch("/api/tasks/{task_id}", response_model=Task)
def update_task(task_id: str, payload: dict):
    task = find_by_id(tasks, task_id, "Задача")
    if "done" in payload:
        task["done"] = checked(payload["done"])
    if "title" in payload:
        title = str(payload["title"]).strip()
        if not title:
            raise HTTPException(status_code=422, detail="Название не может быть пустым")
        task["title"] = title[:120]
    if "deadline" in payload:
        value = str(payload["deadline"])
        if value:
            try:
                date.fromisoformat(value)
            except ValueError:
                raise HTTPException(
                    status_code=422, detail="Дедлайн должен быть датой ГГГГ-ММ-ДД"
                )
        task["deadline"] = value[:40]
    if "stage" in payload:
        try:
            task["stage"] = Stage(payload["stage"]).value
        except ValueError:
            raise HTTPException(status_code=422, detail="Неизвестный этап задачи")
    return task


@api.delete("/api/tasks/{task_id}")
def delete_task(task_id: str):
    tasks.remove(find_by_id(tasks, task_id, "Задача"))
    return {"ok": True}


@api.get("/api/boxes", response_model=list[Box])
def get_boxes():
    for box in boxes:
        if not box.get("qr_token"):
            box["qr_token"] = new_qr_token()
        sync_box_status(box["id"])
    return list(boxes)


@api.post("/api/boxes", response_model=Box, status_code=201)
def create_box(payload: BoxCreate):
    status = (
        payload.status if payload.status in ALLOWED_BOX_STATUSES else "Упаковывается"
    )
    box = {
        "id": str(uuid4()),
        **payload.model_dump(),
        "status": status,
        "qr_token": new_qr_token(),
    }
    box["number"] = active_data()["next_number"]
    active_data()["next_number"] += 1
    boxes.insert(0, box)
    return box


@api.patch("/api/boxes/{box_id}", response_model=Box)
def update_box(box_id: str, payload: dict):
    box = find_by_id(boxes, box_id, "Коробка")
    for field in ("name", "room", "status"):
        if field in payload:
            value = str(payload[field]).strip()
            if not value:
                raise HTTPException(
                    status_code=422, detail=f"Поле {field} не может быть пустым"
                )
            if field == "status" and value not in ALLOWED_BOX_STATUSES:
                raise HTTPException(
                    status_code=422, detail="Недопустимый статус коробки"
                )
            box[field] = value[:80]
    sync_box_status(box_id)
    if "status" in payload and box["status"] != payload["status"]:
        raise HTTPException(409, "Сначала упакуйте вещи")
    return box


@api.delete("/api/boxes/{box_id}")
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


@api.get("/api/boxes/{box_id}/qr")
def get_box_qr(box_id: str):
    box = find_by_id(boxes, box_id, "Коробка")
    token = box.get("qr_token") or ""
    if not token:
        token = new_qr_token()
        box["qr_token"] = token

    url = f"{storage.public_url}/box/{token}"
    qr = segno.make(url, error="m")
    buffer = io.BytesIO()
    qr.save(buffer, kind="svg", scale=10, border=4, xmldecl=False, svgns=True)
    return Response(content=buffer.getvalue(), media_type="image/svg+xml")


@api.get("/api/boxes/by-token/{token}", response_model=Box)
def get_box_by_token(token: str):
    for box in boxes:
        if box.get("qr_token") == token:
            return box
    raise HTTPException(status_code=404, detail="Коробка не найдена")


@api.get("/api/items", response_model=list[Item])
def get_items(q: str | None = None):
    sync_checklist()
    for box in boxes:
        sync_box_status(box["id"])
    if not q:
        return list(items)
    needle = q.strip().casefold()
    return [
        item
        for item in items
        if needle in item["name"].casefold() or needle in item["room"].casefold()
    ]


@api.post("/api/items", response_model=Item, status_code=201)
def create_item(payload: ItemCreate):
    if not any(box["id"] == payload.box_id for box in boxes):
        raise HTTPException(status_code=422, detail="Указанная коробка не существует")
    item = {"id": str(uuid4()), **payload.model_dump()}
    item["status"] = "Упаковано" if item["packed"] else "Не упаковано"
    items.insert(0, item)
    sync_box_status(item["box_id"])
    sync_checklist()
    return item


@api.patch("/api/items/{item_id}", response_model=Item)
def update_item(item_id: str, payload: dict):
    item = find_by_id(items, item_id, "Вещь")
    old_box = item["box_id"]
    allowed = {
        "name",
        "box_id",
        "room",
        "fragile",
        "essential",
        "owner",
        "packed",
        "status",
    }
    for field, value in payload.items():
        if field not in allowed:
            continue
        if field in {"name", "box_id", "room", "status", "owner"}:
            value = str(value).strip()
            if field in {"name", "box_id", "room"} and not value:
                raise HTTPException(
                    status_code=422, detail=f"Поле {field} не может быть пустым"
                )
            value = value[:120]
        if field == "box_id" and not any(box["id"] == value for box in boxes):
            raise HTTPException(
                status_code=422, detail="Указанная коробка не существует"
            )
        if field in {"fragile", "essential", "packed"} and not isinstance(value, bool):
            raise HTTPException(
                status_code=422, detail=f"Поле {field} должно быть булевым"
            )
        item[field] = value
    item["status"] = "Упаковано" if item["packed"] else "Не упаковано"
    sync_box_status(old_box)
    sync_box_status(item["box_id"])
    sync_checklist()
    return item


@api.delete("/api/items/{item_id}")
def delete_item(item_id: str):
    item = find_by_id(items, item_id, "Вещь")
    items.remove(item)
    for entry in list(checklist):
        if entry.get("item_id") == item_id:
            checklist.remove(entry)
    sync_box_status(item["box_id"])
    return {"ok": True}


@api.get("/api/notes", response_model=list[Note])
def get_notes():
    return list(notes)


@api.post("/api/notes", response_model=Note, status_code=201)
def create_note(payload: NoteCreate):
    note = {"id": str(uuid4()), **payload.model_dump()}
    notes.insert(0, note)
    return note


@api.delete("/api/notes/{note_id}")
def delete_note(note_id: str):
    notes.remove(find_by_id(notes, note_id, "Заметка"))
    return {"ok": True}


@api.get("/api/guides", response_model=list[Guide])
def get_guides():
    return list(guides)


@api.post("/api/guides", response_model=Guide, status_code=201)
def create_guide(payload: GuideCreate):
    guide = {"id": str(uuid4()), **payload.model_dump()}
    guides.insert(0, guide)
    return guide


@api.delete("/api/guides/{guide_id}")
def delete_guide(guide_id: str):
    guide = find_by_id(guides, guide_id, "Памятка")
    guides.remove(guide)
    return {"ok": True}


@api.get("/api/checklist")
def get_checklist():
    sync_checklist()
    entries = list(checklist)
    rooms = sorted({entry.get("room", "Без комнаты") for entry in entries})
    return {
        "items": entries,
        "rooms": [
            {
                "name": room,
                "items": [
                    entry
                    for entry in entries
                    if entry.get("room", "Без комнаты") == room
                ],
            }
            for room in rooms
        ],
        "essential_items": [
            {"id": item["id"], "name": item["name"], "packed": item["packed"]}
            for item in items
            if item["essential"]
        ],
    }


@api.post("/api/checklist/items", response_model=ChecklistEntry, status_code=201)
def create_checklist_entry(payload: ChecklistEntryCreate):
    entry = {
        "id": str(uuid4()),
        "name": payload.name.strip(),
        "room": payload.room.strip() or "Без комнаты",
        "packed": False,
        "item_id": None,
    }
    checklist.insert(0, entry)
    return entry


@api.patch("/api/checklist/items/{entry_id}", response_model=ChecklistEntry)
def update_checklist_entry(entry_id: str, payload: dict):
    entry = find_by_id(checklist, entry_id, "Пункт чек-листа")
    if entry.get("item_id"):
        item = next((i for i in items if i["id"] == entry["item_id"]), None)
        if item:
            if "packed" in payload:
                item["packed"] = checked(payload["packed"])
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
        entry["packed"] = checked(payload["packed"])
    return entry


@api.delete("/api/checklist/items/{entry_id}")
def delete_checklist_entry(entry_id: str):
    entry = find_by_id(checklist, entry_id, "Пункт чек-листа")
    if entry.get("item_id"):
        raise HTTPException(
            status_code=409,
            detail="Вещь находится в коробке и не может быть удалена из чек-листа",
        )
    checklist.remove(entry)
    return {"ok": True}


def checked(value):
    if not isinstance(value, bool):
        raise HTTPException(422, "Ожидалось логическое значение")
    return value


@api.post("/api/boxes/{box_id}/rotate")
def rotate(box_id: str):
    box = find_by_id(boxes, box_id, "Коробка")
    box["qr_token"] = new_qr_token()
    return box


app.include_router(api)

# A built frontend can be served on the same origin as the API.
static_dir = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if (static_dir / "index.html").is_file():

    @app.get("/box/{token}", include_in_schema=False)
    @app.get("/", include_in_schema=False)
    def page():
        return FileResponse(static_dir / "index.html")

    app.mount("/assets", StaticFiles(directory=static_dir / "assets"))

    @app.get("/moving.svg", include_in_schema=False)
    def art():
        return FileResponse(static_dir / "moving.svg")
