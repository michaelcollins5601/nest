from datetime import date
import json
import math
from typing import Literal
from uuid import uuid4

from fastapi import HTTPException
from pydantic import Field

from .items import Label, Payload, path


class Option(Payload):
    id: str | None = None
    label: Label
    is_done: bool = False
    archived: bool = False


class NewField(Payload):
    owner_id: str | None = None
    label: Label
    kind: Literal["text", "number", "date", "checkbox", "select", "status"]
    options: list[Option] = Field(default_factory=list)


class EditField(Payload):
    label: Label | None = None
    archived: bool | None = None
    options: list[Option] | None = None


class Cell(Payload):
    value: str | int | float | bool | None


def get_field(db, field_id):
    field = db.execute("SELECT * FROM fields WHERE id=?", (field_id,)).fetchone()
    if field is None:
        raise HTTPException(404, "Field not found")
    return field


def save_options(db, field_id, kind, options):
    if kind not in ("select", "status"):
        if options:
            raise HTTPException(422, "Only select and status fields have options")
        return
    labels = [option.label.lower() for option in options if not option.archived]
    if not labels or len(labels) != len(set(labels)):
        raise HTTPException(422, "Provide distinct active choices")

    # Never lose or transplant an ID already referenced by a cell.
    existing = {row[0] for row in db.execute("SELECT id FROM options WHERE field_id=?", (field_id,))}
    supplied = [opt.id for opt in options if opt.id is not None]
    if set(supplied) != existing or len(supplied) != len(existing):
        raise HTTPException(422, "Include every existing option exactly once")
    for pos, option in enumerate(options):
        db.execute("""
            INSERT INTO options (id, field_id, label, position, is_done, archived)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET label=excluded.label, position=excluded.position,
                is_done=excluded.is_done, archived=excluded.archived
        """, (option.id or str(uuid4()), field_id, option.label, pos, option.is_done, option.archived))


def create(db, body: NewField):
    path(db, body.owner_id)
    field_id = str(uuid4())
    db.execute("INSERT INTO fields (id, owner_id, label, kind) VALUES (?, ?, ?, ?)",
               (field_id, body.owner_id, body.label, body.kind))
    save_options(db, field_id, body.kind, body.options)


def edit(db, field_id, body: EditField):
    field = get_field(db, field_id)
    path(db, field["owner_id"])
    if body.options is not None:
        save_options(db, field_id, field["kind"], body.options)
    db.execute("UPDATE fields SET label=COALESCE(?, label), archived=COALESCE(?, archived) WHERE id=?",
               (body.label, body.archived, field_id))


def valid(db, field, value):
    kind = field["kind"]
    if kind == "text":
        return isinstance(value, str)
    if kind == "number":
        return type(value) is int or (type(value) is float and math.isfinite(value))
    if kind == "checkbox":
        return isinstance(value, bool)
    if not isinstance(value, str):
        return False
    if kind == "date":
        try:
            return date.fromisoformat(value).isoformat() == value
        except ValueError:
            return False
    return db.execute("SELECT 1 FROM options WHERE id=? AND field_id=? AND archived=0",
                      (value, field["id"])).fetchone() is not None


def set_cell(db, uid, field_id, value, *, status_only=False):
    field = get_field(db, field_id)
    item = path(db, uid)[-1]
    if field["archived"] or item["parent_id"] != field["owner_id"]:
        raise HTTPException(422, "Field is unavailable here")
    if status_only and field["kind"] != "status":
        raise HTTPException(422, "Board changes require a status field")
    if value is None:
        db.execute("DELETE FROM item_values WHERE item_id=? AND field_id=?", (uid, field_id))
    elif valid(db, field, value):
        db.execute("""
            INSERT INTO item_values VALUES (?, ?, ?)
            ON CONFLICT(item_id, field_id) DO UPDATE SET value_json=excluded.value_json
        """, (uid, field_id, json.dumps(value)))
    else:
        raise HTTPException(422, "Invalid field value")
