import json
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


CellValue = str | int | float | bool | list[str] | None


class NewItem(Rename):
    field_id: str | None = None
    option_id: CellValue = None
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


def _preview(text, needle, field=None):
    folded = text.casefold()
    start = folded.find(needle)
    if start < 0:
        return None
    end = start + len(needle)
    # A case-folded character can occupy multiple positions (e.g. ß).
    if len(folded) != len(text):
        offset = 0
        for i, char in enumerate(text):
            next_offset = offset + len(char.casefold())
            if offset <= start < next_offset:
                first = i
            if next_offset >= end:
                start, end = first, i + 1
                break
            offset = next_offset
    return dict(field=field,
                before=('…' if start > 32 else '') + text[max(0, start-32):start],
                match=text[start:end],
                after=text[end:end+52] + ('…' if end+52 < len(text) else ''))


def search(db, query):
    needle = query.strip().casefold()
    rows = db.execute("SELECT id,parent_id,name,icon,note FROM items WHERE trashed_at IS NULL")
    active = {row['id']: row for row in rows}
    # Insertion order gives names priority over notes and then text columns.
    hits = {uid: None for uid, item in active.items() if needle in item['name'].casefold()}
    if needle:
        for uid, item in active.items():
            if uid not in hits and (preview := _preview(item['note'], needle)):
                hits[uid] = preview
        for uid, name, text in db.execute("SELECT item_id,name,text FROM attachments ORDER BY item_id,position"):
            if uid in active and uid not in hits:
                preview = _preview(text, needle) or _preview(name, needle)
                if preview:
                    hits[uid] = preview
        for uid, label, raw in db.execute("""
            SELECT v.item_id, f.label, v.value_json FROM item_values v
            JOIN fields f ON f.id=v.field_id
            JOIN items i ON i.id=v.item_id AND i.parent_id IS f.owner_id
            WHERE f.kind='text' AND f.archived=0 AND i.trashed_at IS NULL
            ORDER BY f.rowid
        """):
            if uid not in hits and (preview := _preview(json.loads(raw), needle, label)):
                hits[uid] = preview

    results = []
    for uid, preview in hits.items():
        trail = []
        node = active[uid]
        while node:
            trail.append(node['name'])
            if node['parent_id'] is None:
                result = dict(id=uid, icon=active[uid]['icon'], path=trail[::-1])
                if preview:
                    result['preview'] = preview
                results.append(result)
                break
            node = active.get(node['parent_id'])
    return results
