import json
from contextlib import closing, contextmanager
from pathlib import Path
import sqlite3
from uuid import uuid4

from fastapi import HTTPException


def connect(path: Path) -> sqlite3.Connection:
    db = sqlite3.connect(path, isolation_level=None)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys = ON")
    return db


def initialize(path: Path):
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    migrations = sorted(Path(__file__).with_name("migrations").glob("*.sql"))
    with closing(connect(path)) as db:
        version = db.execute("PRAGMA user_version").fetchone()[0]
        if version > len(migrations):
            raise RuntimeError("This database requires a newer version of Nest.")
        if version == len(migrations):
            return
        if version:
            backup = path.with_name(f"{path.name}.pre-v{len(migrations)}-{uuid4()}.bak")
            with closing(sqlite3.connect(backup)) as dest:
                db.backup(dest)
        sql = "\n".join(m.read_text(encoding="utf-8") for m in migrations[version:])
        db.executescript(f"BEGIN IMMEDIATE;\n{sql}\nPRAGMA user_version={len(migrations)};\nCOMMIT;")

        if version:
            for old in path.parent.glob(f"{path.name}.pre-v*-*.bak"):
                if old != backup:
                    old.unlink(missing_ok=True)


def revision(db):
    return db.execute("SELECT revision FROM workspace").fetchone()[0]


@contextmanager
def transaction(path: Path, expected: str | None = None):
    # A reader gets one consistent snapshot. A writer claims its revision
    # before checking references or changing any of the affected rows.
    with closing(connect(path)) as db, db:
        db.execute("BEGIN" if expected is None else "BEGIN IMMEDIATE")
        if expected is not None:
            if str(revision(db)) != expected:
                raise HTTPException(409, "Workspace changed. Refresh and check your edit.")
            db.execute("UPDATE workspace SET revision=revision+1")
        yield db


def snapshot(db):
    items = [dict(row, values={}) for row in db.execute(
        "SELECT * FROM items ORDER BY parent_id, position")]
    by_id = {item["id"]: item for item in items}
    for uid, field_id, value in db.execute("SELECT item_id, field_id, value_json FROM item_values"):
        by_id[uid]["values"][field_id] = json.loads(value)
    version = db.execute("PRAGMA user_version").fetchone()[0]
    if version >= 8:
        for row in db.execute("SELECT * FROM attachments ORDER BY item_id,position"):
            file = dict(row)
            file.pop("position")
            by_id[file.pop("item_id")].setdefault("attachments", []).append(file)
    order = "display_position IS NULL, display_position, rowid" if version >= 7 else "rowid"
    fields = {row["id"]: dict(row, options=[], archived=bool(row["archived"]))
              for row in db.execute(f"SELECT * FROM fields ORDER BY {order}")}
    for row in db.execute("SELECT * FROM options ORDER BY field_id, position"):
        option = dict(
            id=row["id"], label=row["label"], is_done=bool(row["is_done"]),
            archived=bool(row["archived"]))
        if version >= 7 and row["display_position"] is not None:
            option["display_position"] = row["display_position"]
        fields[row["field_id"]]["options"].append(option)
    views = dict(db.execute("SELECT owner_key, kind FROM views"))
    if version >= 5:
        for uid, fid, target in db.execute(
                "SELECT source_id,field_id,target_id FROM relations ORDER BY position"):
            by_id[uid]["values"].setdefault(fid, []).append(target)
        _progress(by_id, fields.values())
    smart_views = []
    if version >= 6:
        smart_views = [dict(id=uid, name=name, rule=json.loads(rule)) for uid, name, rule
                       in db.execute("SELECT id,name,rule FROM smart_views ORDER BY rowid")]
    return dict(revision=revision(db), items=items, fields=list(fields.values()),
                views=views, smart_views=smart_views)


def _progress(items, fields):
    """Only count direct children of owners with an explicit completion field."""
    completion = {}
    for field in fields:
        owner = field["owner_id"]
        if not owner or field["archived"] or field["role"] != "completion":
            continue
        done = {True} if field["kind"] == "checkbox" else {
            o["id"] for o in field["options"] if o["is_done"] and not o["archived"]}
        if done and not items[owner]["trashed_at"]:
            completion[owner] = (field["id"], done)
    for child in items.values():
        owner = child["parent_id"]
        if child["trashed_at"] or owner not in completion:
            continue
        fid, done = completion[owner]
        progress = items[owner].setdefault("progress", {"done": 0, "total": 0})
        progress["total"] += 1
        if child["values"].get(fid) in done:
            progress["done"] += 1
