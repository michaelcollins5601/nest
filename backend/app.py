from pathlib import Path
import re
import sqlite3

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from . import db, fields, items, views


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
            if "if-match" not in request.headers:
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

    def mutate(request, operation):
        with db.transaction(db_path, request.headers["if-match"]) as conn:
            operation(conn)
            return db.snapshot(conn)

    @app.get("/api/state")
    def state():
        with db.transaction(db_path) as conn:
            return db.snapshot(conn)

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
            item = next(i for i in db.snapshot(conn)["items"] if i["id"] == uid)
            return dict(item=item, breadcrumbs=trail[:-1], revision=db.revision(conn))

    @app.post("/api/items")
    def add(request: Request, body: items.NewItem):
        return mutate(request, lambda c: views.create_item(c, body))

    @app.patch("/api/items/{uid}")
    def rename(request: Request, uid: str, body: items.Rename):
        return mutate(request, lambda c: items.rename(c, uid, body.name))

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

    @app.patch("/api/fields/{field_id}")
    def edit_field(request: Request, field_id: str, body: fields.EditField):
        return mutate(request, lambda c: fields.edit(c, field_id, body))

    @app.put("/api/items/{uid}/values/{field_id}")
    def set_cell(request: Request, uid: str, field_id: str, body: fields.Cell):
        return mutate(request, lambda c: fields.set_cell(c, uid, field_id, body.value))

    @app.put("/api/views/{owner_key}")
    def remember(request: Request, owner_key: str, body: views.View):
        return mutate(request, lambda c: views.set_view(c, owner_key, body.kind))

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
