from typing import Literal
import json
from uuid import uuid4

from fastapi import HTTPException

from . import fields, items, queries


class View(items.Payload):
    lang: Literal["he","en"] = "en"
    kind: Literal["list", "table", "board", "gallery"]


class Drop(items.Payload):
    item_id: str
    field_id: str
    option_id: items.CellValue
    before_id: str | None


def set_view(db, owner_key, kind, lang="en"):
    if owner_key != "root":
        items.path(db, owner_key)
    db.execute("""
        INSERT INTO views VALUES (?, ?)
        ON CONFLICT(owner_key) DO UPDATE SET kind=excluded.kind
    """, (owner_key, kind))


def create_item(db, body: items.NewItem):
    uid = items.create_item(db, body)
    if body.field_id is not None:
        fields.set_cell(db, uid, body.field_id, body.option_id)
    elif body.option_id is not None:
        raise HTTPException(422, "Missing group field")


def drop(db, body: Drop):
    # The enclosing API transaction rolls the cell back if placement fails.
    fields.set_cell(db, body.item_id, body.field_id, body.option_id)
    owner = items.find(db, body.item_id)["parent_id"]
    items.move_item(db, body.item_id, owner, body.before_id)


class Saved(items.Payload):
    name: items.Label
    rule: queries.Rule


def store(conn, snapshot, body, uid=None):
    queries.validate(snapshot, body.rule)
    rule = json.dumps(body.rule.model_dump())
    if uid is None:
        conn.execute("INSERT INTO smart_views VALUES (?,?,?)", (str(uuid4()), body.name, rule))
    elif not conn.execute("UPDATE smart_views SET name=?,rule=? WHERE id=?", (body.name, rule, uid)).rowcount:
        raise HTTPException(404, "Unknown saved view")


def remove(conn, uid):
    if not conn.execute("DELETE FROM smart_views WHERE id=?", (uid,)).rowcount:
        raise HTTPException(404, "Unknown saved view")
