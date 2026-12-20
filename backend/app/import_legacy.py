"""One-way local import. Never auto-assign an old database to a web user."""

import argparse
import json
from contextlib import closing
from getpass import getpass
from pathlib import Path

from . import main, storage


def migrate(path, login, password):
    raw = json.loads(path.read_text(encoding="utf-8-sig"))
    storage.init()
    with closing(storage.connect()) as db, db:
        db.execute("BEGIN IMMEDIATE")
        user = db.execute(
            "SELECT password FROM users WHERE login=?", (login,)
        ).fetchone()
        if not user:
            raise ValueError("Аккаунт не найден")
        storage.hasher.verify(user[0], password)
        if db.execute("SELECT 1 FROM moves WHERE owner=?", (login,)).fetchone():
            raise ValueError("Для импорта нужен пустой аккаунт")
        for old in raw["sets"].values():
            move = main.default_data(main.NewMove(name=old["name"]).name)
            for key, model in [
                ("tasks", main.Task),
                ("items", main.Item),
                ("notes", main.Note),
                ("guides", main.Guide),
                ("checklist", main.ChecklistEntry),
            ]:
                move[key] = [
                    model.model_validate(x).model_dump(mode="json")
                    for x in old.get(key, [])
                ]
            for number, box in enumerate(old["boxes"], 1):
                move["boxes"].append(
                    main.Box.model_validate(
                        {**box, "number": number, "qr_token": main.new_qr_token()}
                    ).model_dump()
                )
            move["next_number"] = len(move["boxes"]) + 1
            ids = {b["id"] for b in move["boxes"]}
            if any(i["box_id"] not in ids for i in move["items"]):
                raise ValueError("Не найдена коробка")
            token = storage.current.set(move)
            try:
                main.sync_checklist()
                for box_id in ids:
                    main.sync_box_status(box_id)
            finally:
                storage.current.reset(token)
            storage.insert(db, login, move)
    return len(raw["sets"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("path", type=Path)
    parser.add_argument("login")
    args = parser.parse_args()
    print(
        "Импортировано переездов:",
        migrate(args.path, args.login.lower(), getpass("Пароль Relovio: ")),
    )
