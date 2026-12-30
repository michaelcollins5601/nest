"""Local files with independently editable plain text between file positions."""

from base64 import b64decode
from typing import Annotated, Literal
from urllib.parse import quote
from uuid import uuid4

from fastapi import HTTPException, Response
from pydantic import Field

from . import items

LIMIT = 25 * 1024 * 1024
Width = Annotated[int, Field(ge=20, le=100)]
Align = Literal["start", "center", "end"]
Display = Literal["card", "preview"]
BINARY = "application/octet-stream"


class File(items.Payload):
    name: Annotated[str, Field(min_length=1, max_length=255, pattern=r"^[^/\\\x00-\x1f\x7f]+$")]
    data: Annotated[str, Field(max_length=4 * ((LIMIT + 2) // 3))]


class Upload(items.Payload):
    files: Annotated[list[File], Field(min_length=1)]


class Dimensions(items.Payload):
    height: Annotated[int, Field(ge=160, le=2000)] | None = None
    card_width: Annotated[int, Field(ge=190, le=4096)] | None = None


class Changes(Dimensions):
    shift: Literal["above", "below"] | None = None
    text: str | None = None
    display: Display | None = None
    width: Width | None = None
    align: Align | None = None
    position: Annotated[int, Field(ge=0)] | None = None


class SavedFile(File, Dimensions):
    id: Annotated[str, Field(pattern=r"^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$")]
    mime: str
    size: int
    text: str
    display: Display
    width: Width
    align: Align


def media_type(data):
    # Only allow inert raster types and PDF previews. Never serve HTML or SVG inline.
    for prefix, kind in ((b"\x89PNG\r\n\x1a\n", "image/png"), (b"\xff\xd8\xff", "image/jpeg"),
                         (b"GIF87a", "image/gif"), (b"GIF89a", "image/gif"), (b"%PDF-", "application/pdf")):
        if data.startswith(prefix):
            return kind
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return BINARY


def insert(conn, uid, position, file):
    data = b64decode(file.data, validate=True)
    if len(data) > LIMIT or file.name.strip() in ("", ".", ".."):
        raise ValueError("Invalid file")
    mime = media_type(data)
    if isinstance(file, SavedFile):
        if file.height is not None and mime != "application/pdf":
            raise ValueError("Invalid preview height")
        if file.mime != mime or file.size != len(data) or (mime == BINARY and file.display != "card"):
            raise ValueError("Invalid attachment metadata")
        fid, display, width, align, text = file.id, file.display, file.width, file.align, file.text
    else:
        fid, display, width, align, text = str(uuid4()), "card", 60, "start", ""
    conn.execute("INSERT INTO file_data VALUES(?,?)", (fid, data))
    conn.execute("""INSERT INTO attachments
        (id,item_id,position,name,mime,size,display,width,align,text)
        VALUES(?,?,?,?,?,?,?,?,?,?)""",
        (fid, uid, position, file.name, mime, len(data), display, width, align, text))
    if isinstance(file, SavedFile):
        conn.execute("UPDATE attachments SET height=?,card_width=? WHERE id=?",
                     (file.height, file.card_width, fid))
    return len(data)


def upload(conn, uid, body):
    items.path(conn, uid)
    start = conn.execute("SELECT count(*) FROM attachments WHERE item_id=?", (uid,)).fetchone()[0]
    total = 0
    for position, file in enumerate(body.files, start):
        try:
            total += insert(conn, uid, position, file)
        except ValueError:
            raise HTTPException(422, "Invalid attachment") from None
        if total > LIMIT:
            raise HTTPException(413, "Select up to 25 MiB at a time")


def get(conn, uid, fid, download):
    items.path(conn, uid)
    row = conn.execute("""SELECT name,mime,data FROM attachments JOIN file_data USING(id)
                          WHERE item_id=? AND id=?""", (uid, fid)).fetchone()
    if not row:
        raise HTTPException(404, "File not found")
    mode = "attachment" if download or row["mime"] == BINARY else "inline"
    return Response(row["data"], media_type=row["mime"], headers={
        "Content-Disposition": f"{mode}; filename*=UTF-8''{quote(row['name'], safe='')}",
        "X-Content-Type-Options": "nosniff",
        "Cross-Origin-Resource-Policy": "same-origin",
        "X-Frame-Options": "SAMEORIGIN",
    })


def edit(conn, uid, fid, changes):
    parent = items.path(conn, uid)[-1]
    rows = conn.execute("SELECT * FROM attachments WHERE item_id=? ORDER BY position", (uid,)).fetchall()
    row = next((r for r in rows if r["id"] == fid), None)
    if not row:
        raise HTTPException(404, "File not found")
    index = row["position"]
    if changes is None or changes.shift:
        # Moving past a paragraph or removing a file never discards surrounding text.
        if changes and changes.model_fields_set != {"shift"}:
            raise HTTPException(422, "Move the file separately")
        previous = rows[index - 1]["text"] if index else parent["note"]
        joined = "\n".join(part for part in (previous, row["text"]) if part)
        above = changes is not None and changes.shift == "above"
        before = "" if above else joined
        if index:
            conn.execute("UPDATE attachments SET text=? WHERE id=?", (before, rows[index - 1]["id"]))
        else:
            conn.execute("UPDATE items SET note=? WHERE id=?", (before, uid))
        if changes:
            conn.execute("UPDATE attachments SET text=? WHERE id=?", (joined if above else "", fid))
            return
        conn.execute("DELETE FROM attachments WHERE id=?", (fid,))
        conn.execute("UPDATE attachments SET position=position-1 WHERE item_id=? AND position>?", (uid, index))
        return
    if changes.height is not None and row["mime"] != "application/pdf":
        raise HTTPException(422, "Only PDF previews support independent height")
    if changes.display == "preview" and row["mime"] == BINARY:
        raise HTTPException(422, "No preview available")
    conn.execute("""UPDATE attachments SET height=coalesce(?,height), card_width=coalesce(?,card_width),
                    display=coalesce(?,display), width=coalesce(?,width),
                    align=coalesce(?,align), text=coalesce(?,text) WHERE id=?""",
                 (changes.height, changes.card_width, changes.display, changes.width, changes.align, changes.text, fid))
    if changes.position is not None:
        if changes.position >= len(rows) or changes.text is not None:
            raise HTTPException(422, "Invalid attachment move")
        # Move files through the page while keeping paragraphs in reading order.
        ids = [r["id"] for r in rows]
        ids.insert(changes.position, ids.pop(index))
        conn.executemany("UPDATE attachments SET position=?,text=? WHERE id=?",
                         ((pos, rows[pos]["text"], key) for pos, key in enumerate(ids)))
