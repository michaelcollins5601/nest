"""Reversible row changes. Run every operation inside the caller's write transaction."""

import json

from fastapi import HTTPException


# Parent tables precede their dependents. Revisions and history never roll back
# with a user edit, so previous If-Match tokens stay invalid after undo.
_KEYS = {
    "items": ("id",),
    "fields": ("id",),
    "options": ("id",),
    "item_values": ("item_id", "field_id"),
    "views": ("owner_key",),
    "relations": ("source_id", "field_id", "target_id"),
    "smart_views": ("id",),
    "attachments": ("id",),
}


def capture(conn):
    return {
        table: {
            tuple(row[key] for key in keys): dict(row)
            for row in conn.execute(f"SELECT * FROM {table}")
        }
        for table, keys in _KEYS.items()
    }


def record(conn, before):
    """Compare transient snapshots but persist only pairs of changed rows."""
    delta = {}
    for table, rows in capture(conn).items():
        old = before[table]
        changes = [[old.get(key), row] for key, row in rows.items() if old.get(key) != row]
        changes.extend([old[key], None] for key in old.keys() - rows.keys())
        if changes:
            delta[table] = changes
    if delta:
        # Only abandoned uploads lose their last reference when redo is cleared.
        for (payload,) in conn.execute("SELECT delta FROM history WHERE undone=1"):
            for old, new in json.loads(payload).get("attachments", []):
                if old is None:
                    conn.execute("DELETE FROM file_data WHERE id=?", (new["id"],))
        conn.execute("DELETE FROM history WHERE undone=1")
        conn.execute("INSERT INTO history(delta) VALUES (?)", (json.dumps(delta),))


def flags(conn):
    undo, redo = conn.execute("""
        SELECT EXISTS(SELECT 1 FROM history WHERE undone=0),
               EXISTS(SELECT 1 FROM history WHERE undone=1)
    """).fetchone()
    return {"can_undo": bool(undo), "can_redo": bool(redo)}


def step(conn, redo: bool):
    direction = "ASC" if redo else "DESC"
    entry = conn.execute(
        f"SELECT id, delta FROM history WHERE undone=? ORDER BY id {direction} LIMIT 1",
        (redo,),
    ).fetchone()
    if entry is None:
        raise HTTPException(409, "Nothing to redo" if redo else "Nothing to undo")
    entry_id, payload = entry
    delta = json.loads(payload)

    # A pair contains [before, after]. A null target removes a created row.
    # Defer recursive item references until the whole edit is restored.
    conn.execute("PRAGMA defer_foreign_keys=ON")
    for table, keys in reversed(_KEYS.items()):
        predicate = " AND ".join(f"{key}=?" for key in keys)
        for pair in delta.get(table, ()):
            if pair[redo] is None:
                previous = pair[not redo]
                conn.execute(f"DELETE FROM {table} WHERE {predicate}",
                             tuple(previous[key] for key in keys))

    for table, keys in _KEYS.items():
        if table not in delta:
            continue
        # Get identifiers only from the live schema. Updating rows in place
        # retains the field ordering supplied by SQLite's rowid.
        columns = [col[1] for col in conn.execute(f"PRAGMA table_info({table})")]
        if table == "attachments":
            for pair in delta[table]:
                if pair[redo] is not None:
                    pair[redo].setdefault("height", None)
                    pair[redo].setdefault("card_width", None)
        # Old edits predate role (v5) and manual display order (v7).
        if table in ("fields", "options"):
            for pair in delta[table]:
                if pair[redo] is not None:
                    pair[redo].setdefault("display_position", None)
                    if table == "fields":
                        pair[redo].setdefault("role", None)
        updates = ", ".join(f"{col}=excluded.{col}" for col in columns if col not in keys)
        placeholders = ", ".join("?" for _ in columns)
        conn.executemany(
            f"INSERT INTO {table} ({', '.join(columns)}) VALUES ({placeholders}) "
            f"ON CONFLICT ({', '.join(keys)}) DO UPDATE SET {updates}",
            (tuple(pair[redo][col] for col in columns)
             for pair in delta[table] if pair[redo] is not None),
        )

    conn.execute("UPDATE history SET undone=? WHERE id=?", (not redo, entry_id))
