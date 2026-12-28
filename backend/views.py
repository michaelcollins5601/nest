from typing import Literal

from fastapi import HTTPException

from . import fields, items


class View(items.Payload):
    lang: Literal["he","en"] = "en"
    kind: Literal["list", "table", "board"]


class Drop(items.Payload):
    item_id: str
    field_id: str
    option_id: str | None
    before_id: str | None


def set_view(db, owner_key, kind, lang="en"):
    if owner_key != "root":
        items.path(db, owner_key)
    owner = None if owner_key == "root" else owner_key
    if kind == "board" and not db.execute(
        "SELECT 1 FROM fields WHERE owner_id IS ? AND kind='status' AND archived=0", (owner,)
    ).fetchone():
        labels = ["לביצוע", "בתהליך", "הושלם"] if lang == "he" else ["To do", "In progress", "Done"]
        fields.create(db, fields.NewField(owner_id=owner, kind="status",
            label="סטטוס" if lang == "he" else "Status",
            options=[fields.Option(label=name, is_done=i==2) for i, name in enumerate(labels)]))
    db.execute("""
        INSERT INTO views VALUES (?, ?)
        ON CONFLICT(owner_key) DO UPDATE SET kind=excluded.kind
    """, (owner_key, kind))


def create_item(db, body: items.NewItem):
    uid = items.create_item(db, body)
    if body.field_id is not None:
        fields.set_cell(db, uid, body.field_id, body.option_id, status_only=True)
    elif body.option_id is not None:
        raise HTTPException(422, "Missing status field")


def drop(db, body: Drop):
    # The enclosing API transaction rolls the cell back if placement fails.
    fields.set_cell(db, body.item_id, body.field_id, body.option_id, status_only=True)
    owner = items.find(db, body.item_id)["parent_id"]
    items.move_item(db, body.item_id, owner, body.before_id)
