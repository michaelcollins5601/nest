from datetime import date
import json
import math
from typing import Literal
from uuid import uuid4
from urllib.parse import urlsplit

from fastapi import HTTPException
from pydantic import Field

from .items import Label, Payload, path


Kind = Literal["text", "number", "date", "checkbox", "select", "status", "url", "multi", "relation"]
Role = Literal["completion", "due"]
CHOICES = ("select", "status", "multi")


class ColumnOrder(Payload):
    owner_id: str | None
    ids: list[str]


class LaneOrder(Payload):
    field_id: str
    ids: list[str]


class Option(Payload):
    # Echoed by clients editing an existing choice. Only lane ordering writes it.
    display_position: int | None = None
    id: str | None = None
    label: Label
    is_done: bool = False
    archived: bool = False


class NewField(Payload):
    owner_id: str | None = None
    label: Label
    kind: Kind
    role: Role | None = None
    options: list[Option] = Field(default_factory=list)


class EditField(Payload):
    kind: Kind | None = None
    role: Role | None = None
    label: Label | None = None
    archived: bool | None = None
    options: list[Option] | None = None


class Cell(Payload):
    value: str | int | float | bool | list[str] | None


class EmptyArchive(Payload):
    confirm: bool


def empty_archive(db):
    """Remove archived columns and their references as a single undoable edit."""
    removed = {r[0] for r in db.execute("SELECT id FROM fields WHERE archived=1")}
    if not removed:
        return
    options = {r[0] for r in db.execute("""
        SELECT id FROM options WHERE field_id IN (SELECT id FROM fields WHERE archived=1)
    """)}
    for uid, raw in db.execute("SELECT id, rule FROM smart_views").fetchall():
        rule = json.loads(raw)
        if removed.isdisjoint(rule["field_ids"]):
            continue
        rule["field_ids"] = [fid for fid in rule["field_ids"] if fid not in removed]
        rule["option_ids"] = [oid for oid in rule["option_ids"] if oid not in options]
        # Losing the last explicit date must not broaden the filter to all due dates.
        if not rule["field_ids"] and rule["preset"] in ("today", "week"):
            rule["auto_due"] = False
        db.execute("UPDATE smart_views SET rule=? WHERE id=?", (json.dumps(rule), uid))
    for table in ("relations", "item_values", "options"):
        db.execute(f"DELETE FROM {table} WHERE field_id IN (SELECT id FROM fields WHERE archived=1)")
    db.execute("DELETE FROM fields WHERE archived=1")


def get_field(db, field_id):
    field = db.execute("SELECT * FROM fields WHERE id=?", (field_id,)).fetchone()
    if field is None:
        raise HTTPException(404, "Field not found")
    return field


def _positions(rows, ids, anchor):
    # Keep hidden columns in their slots so restoring one does not reset the order.
    visible = {r["id"] for r in rows if not r["archived"]} | {anchor}
    if len(ids) != len(visible) or set(ids) != visible:
        raise HTTPException(422, "Include each visible column exactly once")
    split = sum((r["display_position"] or 0) < 0 for r in rows)
    slots = [r["id"] if r["archived"] else None for r in rows]
    slots.insert(split, None)
    order = iter(ids)
    merged = [next(order) if uid is None else uid for uid in slots]
    zero = merged.index(anchor)
    return [(pos - zero, uid) for pos, uid in enumerate(merged) if uid != anchor]


def order_columns(db, body: ColumnOrder):
    path(db, body.owner_id)
    rows = db.execute("""
        SELECT id, archived, display_position FROM fields WHERE owner_id IS ?
        ORDER BY display_position IS NULL, display_position, rowid
    """, (body.owner_id,)).fetchall()
    db.executemany("UPDATE fields SET display_position=? WHERE id=?",
                   _positions(rows, body.ids, "name"))


def order_lanes(db, body: LaneOrder):
    field = get_field(db, body.field_id)
    path(db, field["owner_id"])
    if field["archived"] or field["kind"] != "status":
        raise HTTPException(422, "Select an active status field")
    rows = db.execute("""
        SELECT id, archived, display_position FROM options WHERE field_id=?
        ORDER BY display_position IS NULL, display_position, position
    """, (body.field_id,)).fetchall()
    db.executemany("UPDATE options SET display_position=? WHERE id=?",
                   _positions(rows, body.ids, "unassigned"))


def save_options(db, field_id, kind, options):
    if kind not in CHOICES:
        if options:
            raise HTTPException(422, "This field type cannot have options")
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


def valid_role(kind, role):
    return (role is None or (role == "due" and kind == "date")
            or (role == "completion" and kind in ("checkbox", "status")))


def assign_role(db, field_id, role):
    field = get_field(db, field_id)
    if not valid_role(field["kind"], role):
        raise HTTPException(422, "The field type does not support this role")
    if role == "completion" and not field["archived"]:
        db.execute("UPDATE fields SET role=NULL WHERE owner_id IS ? AND role='completion'",
                   (field["owner_id"],))
    db.execute("UPDATE fields SET role=? WHERE id=?", (role, field_id))


def create(db, body: NewField):
    path(db, body.owner_id)
    field_id = str(uuid4())
    db.execute("INSERT INTO fields (id, owner_id, label, kind) VALUES (?, ?, ?, ?)",
               (field_id, body.owner_id, body.label, body.kind))
    save_options(db, field_id, body.kind, body.options)
    assign_role(db, field_id, body.role)


def change_kind(db, field, kind, options):
    """Convert the whole column, including moved and trashed items."""
    fid, old = field["id"], field["kind"]
    if kind == old:
        return
    if old not in CHOICES and kind in CHOICES and not options:
        raise HTTPException(422, "Provide choices for this field")
    if not (old in ("select", "status") and kind in ("select", "status")):
        for (rule,) in db.execute("SELECT rule FROM smart_views"):
            if fid in json.loads(rule).get("field_ids", []):
                raise HTTPException(422, "Update saved views that use this field first")
    if db.execute("SELECT 1 FROM relations WHERE field_id=?", (fid,)).fetchone():
        raise HTTPException(422, "Remove links before changing field type")
    labels = dict(db.execute("SELECT id,label FROM options WHERE field_id=?", (fid,)))
    changes = []
    for uid, raw in db.execute("SELECT item_id,value_json FROM item_values WHERE field_id=?", (fid,)):
        value = json.loads(raw)
        if old in CHOICES and kind == "text":
            selected = value if old == "multi" else [value]
            value = ", ".join(labels[key] for key in selected)
        elif old in ("status", "select") and kind == "multi":
            value = [value]
        elif old in ("status", "select") and kind in ("status", "select"):
            continue
        else:
            raise HTTPException(422, "Incompatible values in this field")
        changes.append((json.dumps(value), uid, fid))
    db.executemany("UPDATE item_values SET value_json=? WHERE item_id=? AND field_id=?", changes)
    if kind not in CHOICES:
        db.execute("DELETE FROM options WHERE field_id=?", (fid,))
    db.execute("UPDATE fields SET kind=?,role=NULL WHERE id=?", (kind, fid))


def edit(db, field_id, body: EditField):
    field = get_field(db, field_id)
    path(db, field["owner_id"])
    if body.kind and body.kind != field["kind"]:
        change_kind(db, field, body.kind, body.options)
        field = get_field(db, field_id)
    if body.options is not None:
        save_options(db, field_id, field["kind"], body.options)
    db.execute("UPDATE fields SET label=COALESCE(?, label), archived=COALESCE(?, archived) WHERE id=?",
               (body.label, body.archived, field_id))
    if "role" in body.model_fields_set:
        assign_role(db, field_id, body.role)
    elif body.archived is False:
        assign_role(db, field_id, field["role"])
    # A board without an active grouping column cannot display its lanes.
    owner = field["owner_id"]
    db.execute("""
        UPDATE views SET kind='table' WHERE owner_key=? AND kind='board'
        AND NOT EXISTS (SELECT 1 FROM fields WHERE owner_id IS ? AND kind='status' AND archived=0)
    """, (owner or "root", owner))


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
    if kind == "url":
        if any(ord(c) < 32 or c.isspace() or c == chr(92) for c in value):
            return False
        try:
            parts = urlsplit(value)
            return (parts.scheme in ("http", "https") and bool(parts.hostname)
                    and (parts.port is None or 0 < parts.port <= 65535))
        except ValueError:
            return False
    if kind == "date":
        try:
            return date.fromisoformat(value).isoformat() == value
        except ValueError:
            return False
    return db.execute("SELECT 1 FROM options WHERE id=? AND field_id=? AND archived=0",
                      (value, field["id"])).fetchone() is not None


def insert_links(db, uid, field_id, targets):
    db.executemany("INSERT INTO relations VALUES (?,?,?,?)",
                   ((uid, field_id, target, pos) for pos, target in enumerate(targets)))


def set_many(db, uid, field, value):
    field_id = field["id"]
    if value is None:
        value = []
    if not isinstance(value, list) or len(value) != len(set(value)):
        raise HTTPException(422, "Expected a list of distinct IDs")
    if field["kind"] == "relation":
        previous = {row[0] for row in db.execute(
            "SELECT target_id FROM relations WHERE source_id=? AND field_id=?", (uid, field_id))}
        for target in set(value) - previous:
            if target == uid or not db.execute("SELECT 1 FROM items WHERE id=?", (target,)).fetchone():
                raise HTTPException(422, "Invalid relation target")
            path(db, target)
        db.execute("DELETE FROM relations WHERE source_id=? AND field_id=?", (uid, field_id))
        insert_links(db, uid, field_id, value)
        return
    previous = db.execute("SELECT value_json FROM item_values WHERE item_id=? AND field_id=?",
                          (uid, field_id)).fetchone()
    available = {row[0] for row in db.execute(
        "SELECT id FROM options WHERE field_id=? AND archived=0", (field_id,))}
    if previous:
        available.update(json.loads(previous[0]))
    if not available.issuperset(value):
        raise HTTPException(422, "Unavailable option")
    db.execute("DELETE FROM item_values WHERE item_id=? AND field_id=?", (uid, field_id))
    if value:
        db.execute("INSERT INTO item_values VALUES (?,?,?)", (uid, field_id, json.dumps(value)))


def set_cell(db, uid, field_id, value, *, status_only=False):
    field = get_field(db, field_id)
    item = path(db, uid)[-1]
    if field["archived"] or item["parent_id"] != field["owner_id"]:
        raise HTTPException(422, "Field is unavailable here")
    if status_only and field["kind"] != "status":
        raise HTTPException(422, "Board changes require a status field")
    if field["kind"] in ("relation", "multi"):
        return set_many(db, uid, field, value)
    if value is None:
        db.execute("DELETE FROM item_values WHERE item_id=? AND field_id=?", (uid, field_id))
    elif valid(db, field, value):
        db.execute("""
            INSERT INTO item_values VALUES (?, ?, ?)
            ON CONFLICT(item_id, field_id) DO UPDATE SET value_json=excluded.value_json
        """, (uid, field_id, json.dumps(value)))
    else:
        raise HTTPException(422, "Invalid field value")
