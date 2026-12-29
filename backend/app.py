from pathlib import Path
from datetime import date
from contextlib import closing
from uuid import uuid4
import re
import sqlite3

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from . import db, fields, items, views, history, backup, queries, attachments


DIST = Path(__file__).resolve().parents[1] / "frontend" / "dist"


def error(code, detail):
    return JSONResponse({"detail": detail}, status_code=code)


def create_app(db_path: Path) -> FastAPI:
    db.initialize(db_path)
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)

    @app.middleware("http")
    async def local_only(request: Request, call_next):
        host = request.headers.get("host", "")
        if not re.fullmatch(r"(localhost|127\.0\.0\.1)(:\d+)?", host):
            return error(403, "Local access only")
        if request.method not in {"GET", "HEAD"}:
            if request.headers.get("origin") not in (None, "http://" + host):
                return error(403, "Invalid origin")
            if request.headers.get("content-type", "").split(";")[0] != "application/json":
                return error(415, "JSON required")
            if request.url.path != "/api/query" and "if-match" not in request.headers:
                return error(428, "If-Match required")
        response = await call_next(request)
        if request.url.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.exception_handler(RequestValidationError)
    async def invalid_payload(request, exc):
        return error(422, "Invalid request data")

    @app.exception_handler(sqlite3.OperationalError)
    async def unavailable(request, exc):
        return error(503, "Cannot access the workspace database")

    def snapshot(conn):
        return dict(db.snapshot(conn), **history.flags(conn))

    def mutate(request, operation, record=True):
        backup.daily(db_path)
        with db.transaction(db_path, request.headers["if-match"]) as conn:
            if record:
                before = history.capture(conn)
            operation(conn)
            if record:
                history.record(conn, before)
            return snapshot(conn)

    @app.post("/api/undo")
    def undo(request: Request):
        return mutate(request, lambda c: history.step(c, False), False)

    @app.post("/api/redo")
    def redo(request: Request):
        return mutate(request, lambda c: history.step(c, True), False)

    @app.get("/api/search")
    def search(q: str = ""):
        with db.transaction(db_path) as conn:
            return {"results": items.search(conn, q), "revision": db.revision(conn)}

    @app.get("/api/export")
    def download():
        with db.transaction(db_path) as conn:
            return JSONResponse(backup.export(conn), headers={
                "Content-Disposition": 'attachment; filename="nest.json"'})

    @app.post("/api/import")
    def replace(request: Request, body: dict):
        if body.get("confirm") is not True or not isinstance(body.get("data"), dict):
            return error(422, "Confirm the replacement first")

        def restore(conn):
            backup.restore(conn, body["data"])
            # The writer holds the revision lock. A separate reader still sees
            # the original workspace until the transaction commits.
            dest = db_path.with_name(f"{db_path.name}.before-import-{uuid4()}.bak")
            with closing(db.connect(db_path)) as source, closing(sqlite3.connect(dest)) as copy:
                source.backup(copy)
        return mutate(request, restore, False)

    @app.get("/api/revision")
    def revision():
        with db.transaction(db_path) as conn:
            return {"revision": db.revision(conn)}

    @app.get("/api/state")
    def state():
        backup.daily(db_path)
        with db.transaction(db_path) as conn:
            return snapshot(conn)

    @app.get("/api/items")
    def children(parent_id: str | None = None):
        with db.transaction(db_path) as conn:
            items.path(conn, parent_id)
            data = db.snapshot(conn)
            direct = [i for i in data["items"] if i["parent_id"] == parent_id and not i["trashed_at"]]
            return dict(items=direct, revision=data["revision"])

    @app.get("/api/items/{uid}")
    def details(uid: str):
        with db.transaction(db_path) as conn:
            trail = items.path(conn, uid)
            data = db.snapshot(conn)
            item = next(i for i in data["items"] if i["id"] == uid)
            children = [{"id": i["id"], "name": i["name"]} for i in data["items"]
                        if i["parent_id"] == uid and not i["trashed_at"]]
            editable = [f for f in data["fields"]
                        if f["owner_id"] == item["parent_id"] and not f["archived"]]
            return dict(item=item, breadcrumbs=trail[:-1], children=children,
                        fields=editable, revision=data["revision"])

    @app.post("/api/items")
    def add(request: Request, body: items.NewItem):
        return mutate(request, lambda c: views.create_item(c, body))

    @app.patch("/api/items/{uid}")
    def rename(request: Request, uid: str, body: items.Details):
        return mutate(request, lambda c: items.edit(c, uid, body))

    @app.post("/api/items/{uid}/attachments")
    def attach(request: Request, uid: str, body: attachments.Upload):
        return mutate(request, lambda c: attachments.upload(c, uid, body))

    @app.get("/api/items/{uid}/attachments/{fid}")
    def get_file(uid: str, fid: str, download: bool = False):
        with db.transaction(db_path) as conn:
            return attachments.get(conn, uid, fid, download)

    @app.patch("/api/items/{uid}/attachments/{fid}")
    def edit_file(request: Request, uid: str, fid: str, body: attachments.Changes):
        return mutate(request, lambda c: attachments.edit(c, uid, fid, body))

    @app.delete("/api/items/{uid}/attachments/{fid}")
    def remove_file(request: Request, uid: str, fid: str):
        return mutate(request, lambda c: attachments.edit(c, uid, fid, None))

    @app.post("/api/items/{uid}/move")
    def move(request: Request, uid: str, body: items.Move):
        return mutate(request, lambda c: items.move_item(c, uid, body.parent_id, body.before_id))

    @app.post("/api/items/{uid}/trash")
    def trash(request: Request, uid: str):
        return mutate(request, lambda c: items.set_trashed(c, uid, True))

    @app.post("/api/items/{uid}/restore")
    def restore(request: Request, uid: str):
        return mutate(request, lambda c: items.set_trashed(c, uid, False))

    @app.post("/api/fields")
    def add_field(request: Request, body: fields.NewField):
        return mutate(request, lambda c: fields.create(c, body))

    @app.post("/api/fields/order")
    def order_columns(request: Request, body: fields.ColumnOrder):
        return mutate(request, lambda c: fields.order_columns(c, body))

    @app.post("/api/board/order")
    def order_lanes(request: Request, body: fields.LaneOrder):
        return mutate(request, lambda c: fields.order_lanes(c, body))

    @app.post("/api/fields/empty-archive")
    def empty_field_archive(request: Request, body: fields.EmptyArchive):
        if not body.confirm:
            return error(422, "Confirm emptying the field archive first")
        return mutate(request, fields.empty_archive)

    @app.patch("/api/fields/{field_id}")
    def edit_field(request: Request, field_id: str, body: fields.EditField):
        return mutate(request, lambda c: fields.edit(c, field_id, body))

    @app.put("/api/items/{uid}/values/{field_id}")
    def set_cell(request: Request, uid: str, field_id: str, body: fields.Cell):
        return mutate(request, lambda c: fields.set_cell(c, uid, field_id, body.value))

    @app.put("/api/views/{owner_key}")
    def remember(request: Request, owner_key: str, body: views.View):
        return mutate(request, lambda c: views.set_view(c, owner_key, body.kind, body.lang))

    @app.post("/api/query")
    def query(rule: queries.Rule):
        with db.transaction(db_path) as conn:
            data = db.snapshot(conn)
            return {"revision": data["revision"], "matches": queries.run(data, rule, date.today())}

    @app.post("/api/smart")
    def create_smart(request: Request, body: views.Saved):
        return mutate(request, lambda c: views.store(c, db.snapshot(c), body))

    @app.put("/api/smart/{uid}")
    def update_smart(request: Request, uid: str, body: views.Saved):
        return mutate(request, lambda c: views.store(c, db.snapshot(c), body, uid))

    @app.delete("/api/smart/{uid}")
    def delete_smart(request: Request, uid: str):
        return mutate(request, lambda c: views.remove(c, uid))

    @app.post("/api/board/drop")
    def drop(request: Request, body: views.Drop):
        return mutate(request, lambda c: views.drop(c, body))

    if (DIST / "assets").exists():
        app.mount("/assets", StaticFiles(directory=DIST / "assets"))

    @app.get("/{route:path}")
    def index(route: str):
        if route.split("/", 1)[0] == "api" or not (DIST / "index.html").is_file():
            raise HTTPException(404, "Not found")
        if route == "nest.svg" and (DIST / route).is_file():
            return FileResponse(DIST / route)
        return FileResponse(DIST / "index.html", headers={"Cache-Control": "no-cache"})

    return app
