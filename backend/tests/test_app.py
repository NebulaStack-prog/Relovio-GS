import json
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient

from app.import_legacy import migrate
from app.main import app

creds = {"login": "test_user", "password": "testing-only-123"}
headers = {"X-Relovio": "1"}


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("RELOVIO_DB", str(tmp_path / "test.sqlite3"))
    with TestClient(app, headers=headers) as c:
        assert c.post("/api/register", json=creds).status_code == 201
        yield c


def move(c):
    r = c.post("/api/sets", json={"name": "Переезд"})
    assert r.status_code == 201
    c.headers["X-Set-Id"] = r.json()["id"]
    return r.json()["id"]


def box(c):
    r = c.post("/api/boxes", json={"name": "Личные вещи", "room": "Кабинет"})
    assert r.status_code == 201
    return r.json()


def test_login(client):
    c = client
    assert c.post("/api/register", json=creds).status_code == 409
    c.post("/api/logout")
    assert c.get("/api/sets").status_code == 401
    assert (
        c.post("/api/login", json={**creds, "password": "wrong-password"}).status_code
        == 401
    )
    assert c.post("/api/login", json=creds).status_code == 200
    assert c.get("/api/me").json() == {"login": creds["login"]}


def test_ownership(client):
    mid = move(client)
    b = box(client)
    other = TestClient(app, headers={**headers, "X-Set-Id": mid})
    other.post("/api/register", json={**creds, "login": "other"})
    assert other.get("/api/sets").json() == []
    assert other.get("/api/overview").status_code == 404
    assert other.get(f"/api/boxes/{b['id']}/qr").status_code == 404
    assert other.delete("/api/sets/" + mid).status_code == 404
    assert len(client.get("/api/boxes").json()) == 1


def test_second_move_and_label(client):
    c = client
    move(c)
    first = box(c)
    mid = move(c)
    b = box(c)
    assert first["id"] != b["id"]
    path = "/api/boxes/" + b["id"]
    c.post(
        "/api/items",
        json={
            "name": "Ноутбук",
            "owner": "private",
            "box_id": b["id"],
            "fragile": True,
        },
    )
    del c.headers["X-Set-Id"]
    r = c.get(path + "/qr?move=" + mid)
    assert r.status_code == 200 and b"<svg" in r.content
    label = "/api/labels/" + b["qr_token"]
    public = TestClient(app)
    assert public.get(label).json() == {
        "room": "Кабинет",
        "number": 1,
        "fragile": True,
        "status": "Упаковывается",
    }
    c.headers["X-Set-Id"] = mid
    rotated = c.post(path + "/rotate").json()["qr_token"]
    assert public.get(label).status_code == 404
    c.delete("/api/sets/" + mid)
    assert public.get("/api/labels/" + rotated).status_code == 404


def test_checklist(client):
    c = client
    move(c)
    b = box(c)
    path = "/api/boxes/" + b["id"]
    assert c.patch(path, json={"status": "В пути"}).status_code == 409
    c.post("/api/items", json={"box_id": b["id"], "name": "Книга"})
    entry = c.get("/api/overview").json()["checklist"][0]
    c.patch("/api/checklist/items/" + entry["id"], json={"packed": True})
    data = c.get("/api/overview").json()
    assert data["items"][0]["packed"] and data["boxes"][0]["status"] == "Заполнена"
    assert c.patch(path, json={"status": "В пути"}).status_code == 200
    c.delete(path)
    data = c.get("/api/overview").json()
    assert not data["checklist"] and not data["items"]


def test_budget_and_writes(client):
    c = client
    move(c)
    assert (
        c.patch("/api/plan", json={"day": "2027-01-10", "budget": 3000}).status_code
        == 200
    )
    assert (
        c.post("/api/expenses", json={"title": "test", "amount": -1}).status_code == 422
    )
    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(
            pool.map(
                lambda i: c.post(
                    "/api/expenses", json={"title": str(i), "amount": 100}
                ),
                range(8),
            )
        )
    assert all(r.status_code == 201 for r in results)
    data = c.get("/api/overview").json()
    assert len(data["expenses"]) == 8 and data["budget"] == 3000
    assert c.delete("/api/expenses/" + data["expenses"][0]["id"]).status_code == 200


def test_import(client, tmp_path):
    p = tmp_path / "old.json"
    old = {
        "sets": {
            "one": {
                "name": "Old",
                "boxes": [{"id": "b1", "name": "Box"}],
                "items": [{"name": "Book", "id": "i1", "box_id": "b1"}],
            }
        }
    }
    p.write_text(json.dumps(old))
    assert migrate(p, **creds) == 1
    assert json.loads(p.read_text()) == old
    client.headers["X-Set-Id"] = client.get("/api/sets").json()[0]["id"]
    assert client.get("/api/overview").json()["checklist"][0]["name"] == "Book"
    with pytest.raises(ValueError):
        migrate(p, **creds)
