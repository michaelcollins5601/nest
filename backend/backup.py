"""Local, consistent daily copies and a portable workspace format."""

from base64 import b64encode
from collections import defaultdict
from contextlib import closing
from datetime import date, datetime
import json
from pathlib import Path
import sqlite3
from tempfile import NamedTemporaryFile, TemporaryDirectory
from typing import Annotated, Literal

from fastapi import HTTPException
from pydantic import Field

from . import db, fields, queries, attachments as files
from .items import Label, Payload


def daily(path: Path) -> Path:
    folder = path.parent / "backups"
    dest = folder / f"{path.name}.{date.today().isoformat()}.bak"
    if dest.exists():
        return dest
    folder.mkdir(mode=0o700, exist_ok=True)
    with NamedTemporaryFile(dir=folder, delete=False) as tmp:
        staged = Path(tmp.name)
    try:
        with closing(db.connect(path)) as source, closing(sqlite3.connect(staged)) as target:
            source.backup(target)
        # Concurrent requests can race after midnight. Only publish a complete copy.
        try:
            dest.hardlink_to(staged)
        except FileExistsError:
            return dest
    finally:
        staged.unlink(missing_ok=True)
    copies = sorted(p for p in folder.glob("*.[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9].bak")
                    if p.name[:-14] == path.name + ".")
    for old in copies[:-7]:
        old.unlink(missing_ok=True)
    return dest


def export(conn: sqlite3.Connection) -> dict:
    snapshot = db.snapshot(conn)
    for item in snapshot["items"]:
        item.pop("progress", None)
        for file in item.get("attachments", []):
            data = conn.execute("SELECT data FROM file_data WHERE id=?", (file["id"],)).fetchone()[0]
            file["data"] = b64encode(data).decode("ascii")
    return dict(smart_views=snapshot["smart_views"], format="nest", version=1, items=snapshot["items"],
                fields=snapshot["fields"], views=snapshot["views"])


ID = Annotated[str, Field(pattern=r"^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$")]


class Item(Payload):
    id: ID
    parent_id: ID | None
    name: Label
    position: int
    trashed_at: str | None
    note: str
    attachments: list[files.SavedFile] = Field(default_factory=list)
    icon: Annotated[str, Field(max_length=16)]
    values: dict[ID, str | int | float | bool | list[str]]


class Option(Payload):
    display_position: int | None = None
    id: ID
    label: Label
    is_done: bool
    archived: bool


class Column(Payload):
    display_position: int | None = None
    id: ID
    owner_id: ID | None
    label: Label
    kind: fields.Kind
    role: fields.Role | None = None
    archived: bool
    options: list[Option]


class Saved(Payload):
    id: ID
    name: Label
    rule: dict


class Document(Payload):
    format: Literal["nest"]
    version: Annotated[int, Field(ge=1, le=1)]
    items: list[Item]
    fields: list[Column]
    views: dict[str, Literal["list", "table", "board", "gallery"]]
    smart_views: list[Saved] = Field(default_factory=list)


def _ordered(items):
    """Check the tree and return parents before children, including trash."""
    children = defaultdict(list)
    for node in items:
        if node.trashed_at is not None:
            datetime.fromisoformat(node.trashed_at)
        children[node.parent_id].append(node)
    for group in children.values():
        if sorted(x.position for x in group) != list(range(len(group))):
            raise ValueError("Bad order")
    queue = list(children[None])
    visited = set()
    for node in queue:
        if node.id in visited:
            raise ValueError("Duplicate item")
        visited.add(node.id)
        queue.extend(children[node.id])
    if len(visited) != len(items):
        raise ValueError("Missing parent or cycle")
    return queue


def _insert(conn, doc):
    conn.executemany("""
        INSERT INTO items(id,parent_id,name,position,trashed_at,note,icon)
        VALUES(?,?,?,?,?,?,?)
    """, ((x.id, x.parent_id, x.name, x.position, x.trashed_at, x.note, x.icon)
          for x in _ordered(doc.items)))
    by_id = {}
    completion = set()
    for f in doc.fields:
        if not fields.valid_role(f.kind, f.role):
            raise ValueError("Incompatible role")
        if f.role == "completion" and not f.archived:
            if f.owner_id in completion:
                raise ValueError("Ambiguous completion field")
            completion.add(f.owner_id)
        if f.kind in fields.CHOICES:
            labels = [o.label.lower() for o in f.options if not o.archived]
            if not labels or len(set(labels)) != len(labels):
                raise ValueError("Invalid choices")
        elif f.options:
            raise ValueError("Unexpected options")
        conn.execute("INSERT INTO fields(id,owner_id,label,kind,archived,role,display_position) VALUES(?,?,?,?,?,?,?)",
                     (f.id, f.owner_id, f.label, f.kind, f.archived, f.role, f.display_position))
        conn.executemany("""
            INSERT INTO options(id,field_id,label,position,is_done,archived,display_position)
            VALUES(?,?,?,?,?,?,?)
        """, ((o.id, f.id, o.label, pos, o.is_done, o.archived, o.display_position)
              for pos, o in enumerate(f.options)))
        by_id[f.id] = f

    # Historical cells can refer to a former parent or an archived option.
    for item in doc.items:
        for pos, file in enumerate(item.attachments):
            files.insert(conn, item.id, pos, file)
        for field_id, val in item.values.items():
            column = by_id[field_id]
            if column.kind in ("relation", "multi"):
                if not isinstance(val, list) or not val or len(val) != len(set(val)):
                    raise ValueError("Expected distinct IDs")
                if column.kind == "relation":
                    fields.insert_links(conn, item.id, field_id, val)
                    continue
                if not set(val).issubset(o.id for o in column.options):
                    raise ValueError("Missing option")
            elif column.kind in ("status", "select"):
                if not any(o.id == val for o in column.options):
                    raise ValueError("Missing option")
            elif not fields.valid(conn, {"kind": column.kind}, val):
                raise ValueError("Invalid value")
            conn.execute("INSERT INTO item_values VALUES(?,?,?)",
                         (item.id, field_id, json.dumps(val, allow_nan=False)))
    owners = {x.id for x in doc.items} | {"root"}
    if not owners.issuperset(doc.views):
        raise ValueError("Unknown view owner")
    conn.executemany("INSERT INTO views VALUES(?,?)", doc.views.items())
    if doc.smart_views:
        state = db.snapshot(conn)
        for view in doc.smart_views:
            rule = queries.Rule.model_validate(view.rule)
            queries.validate(state, rule)
            conn.execute("INSERT INTO smart_views VALUES(?,?,?)",
                         (view.id, view.name, rule.model_dump_json()))


def restore(conn: sqlite3.Connection, payload: dict):
    """Validate on a disposable database before replacing data in the caller's transaction."""
    if not conn.in_transaction:
        raise RuntimeError("Restore requires a transaction")
    try:
        doc = Document.model_validate(payload)
        with TemporaryDirectory() as tmp:
            staged = Path(tmp) / "validation.db"
            db.initialize(staged)
            with db.transaction(staged, "0") as check:
                _insert(check, doc)
    except (KeyError, ValueError, OverflowError, sqlite3.IntegrityError):
        raise HTTPException(422, "Invalid Nest backup") from None

    for table in ("history", "attachments", "file_data", "smart_views", "relations", "views",
                  "item_values", "options", "fields", "items"):
        conn.execute(f"DELETE FROM {table}")
    _insert(conn, doc)
