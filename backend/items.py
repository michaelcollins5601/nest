from datetime import datetime, timezone
from typing import Annotated
from uuid import UUID, uuid4

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, StringConstraints


Label = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]


class Payload(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Rename(Payload):
    name: Label


class NewItem(Rename):
    field_id: str | None = None
    option_id: str | None = None
    id: str | None = None
    parent_id: str | None = None
    before_id: str | None = None


class Move(Payload):
    parent_id: str | None
    before_id: str | None = None


def find(db, uid):
    row = db.execute("SELECT * FROM items WHERE id=?", (uid,)).fetchone()
    if row is None:
        raise HTTPException(404, "Item not found")
    return dict(row)


def path(db, uid):
    """Active ancestors, including the item itself, root first."""
    result = []
    while uid is not None:
        item = find(db, uid)
        if item["trashed_at"]:
            raise HTTPException(422, "Restore the trashed branch first")
        result.append(item)
        uid = item["parent_id"]
    return result[::-1]


def siblings(db, parent):
    return [row["id"] for row in db.execute(
        "SELECT id FROM items WHERE parent_id IS ? ORDER BY position", (parent,))]


def renumber(db, order):
    db.executemany("UPDATE items SET position=? WHERE id=?", enumerate(order))


def move_item(db, uid, parent_id, before_id):
    item = path(db, uid)[-1]
    if any(node["id"] == uid for node in path(db, parent_id)):
        raise HTTPException(422, "Cannot move an item into its own branch")
    old = item["parent_id"]
    order = [key for key in siblings(db, parent_id) if key != uid]
    if before_id is None:
        order.append(uid)
    else:
        if before_id not in order or find(db, before_id)["trashed_at"]:
            raise HTTPException(422, "Invalid insertion point")
        order.insert(order.index(before_id), uid)
    if old != parent_id:
        db.execute("UPDATE items SET parent_id=? WHERE id=?", (parent_id, uid))
        renumber(db, siblings(db, old))
    renumber(db, order)


def create_item(db, body: NewItem):
    path(db, body.parent_id)
    try:
        uid = str(uuid4() if body.id is None else UUID(body.id))
    except ValueError:
        raise HTTPException(422, "Invalid item ID") from None
    if db.execute("SELECT 1 FROM items WHERE id=?", (uid,)).fetchone():
        raise HTTPException(409, "That item already exists")
    position = db.execute("SELECT COUNT(*) FROM items WHERE parent_id IS ?",
                          (body.parent_id,)).fetchone()[0]
    db.execute("INSERT INTO items (id, parent_id, name, position) VALUES (?, ?, ?, ?)",
               (uid, body.parent_id, body.name, position))
    if body.before_id is not None:
        move_item(db, uid, body.parent_id, body.before_id)
    return uid


def rename(db, uid, name):
    path(db, uid)
    db.execute("UPDATE items SET name=? WHERE id=?", (name, uid))


def set_trashed(db, uid, trash):
    item = find(db, uid)
    path(db, item["parent_id"])
    if bool(item["trashed_at"]) == trash:
        raise HTTPException(422, "No change to trash state")
    marker = datetime.now(timezone.utc).isoformat() if trash else None
    db.execute("UPDATE items SET trashed_at=? WHERE id=?", (marker, uid))


class Details(Payload):
    name: Label | None = None
    note: str | None = None
    icon: Annotated[str, StringConstraints(max_length=16)] | None = None
    values: dict[str, str | int | float | bool | list[str] | None] = {}


def edit(db, uid, body):
    from .fields import set_cell
    path(db, uid)
    db.execute("""UPDATE items SET name=coalesce(?,name), note=coalesce(?,note),
                  icon=coalesce(?,icon) WHERE id=?""", (body.name, body.note, body.icon, uid))
    for field_id, value in body.values.items():
        set_cell(db, uid, field_id, value)


def search(db, query):
    needle = query.strip().casefold()
    rows = db.execute("SELECT id,parent_id,name,icon FROM items WHERE trashed_at IS NULL")
    active = {row['id']: dict(row) for row in rows}
    results = []
    for item in active.values():
        if needle not in item['name'].casefold():
            continue
        trail = []
        node = item
        while node:
            trail.append(node['name'])
            if node['parent_id'] is None:
                results.append(dict(id=item['id'], icon=item['icon'], path=trail[::-1]))
                break
            node = active.get(node['parent_id'])
    return results
