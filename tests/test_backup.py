from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from datetime import date, timedelta
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from fastapi import HTTPException

from backend import backup, db
from tests.support import Workspace


class ImportTests(Workspace):
    def setUp(self):
        super().setUp()
        owner = self.add("Study")
        child = self.add("Quiz", owner)
        self.write("/fields", owner_id=owner, kind="select", label="Level",
                   options=[{"label": "Hard"}, {"label": "Easy"}])
        field = self.state["fields"][0]
        options = field["options"]
        self.value(child, field["id"], options[0]["id"])
        self.write("/fields/" + field["id"], method="PATCH",
                   options=[dict(options[0], archived=True), options[1]])
        self.write("/views/" + owner, method="PUT", kind="table")
        self.write("/items/" + child + "/move", parent_id=None)
        self.write("/items/" + owner + "/trash")
        with db.transaction(self.db) as conn:
            self.payload = backup.export(conn)

    def test_import_reopen(self):
        dest = self.db.with_name("restored.db")
        db.initialize(dest)
        with db.transaction(dest, "0") as conn:
            conn.execute("INSERT INTO history(delta) VALUES ('{}')")
            conn.execute("INSERT INTO views VALUES ('root','board')")
            backup.restore(conn, self.payload)
        db.initialize(dest)
        with db.transaction(dest) as conn:
            self.assertEqual(backup.export(conn), self.payload)
            self.assertEqual(db.revision(conn), 1)
            self.assertEqual(conn.execute("SELECT count(*) FROM history").fetchone()[0], 0)

    def test_bad_inputs_preserve_original(self):
        for change in (
            lambda b: b.update(version=True),
            lambda b: b.update(version=2),
            lambda b: b["items"][0].update(parent_id=b["items"][0]["id"]),
            lambda b: b["items"][1].update(position=10),
            lambda b: b["items"][0].update(id="invalid"),
            lambda b: b["fields"][0]["options"].pop(0),
            lambda b: b["views"].update(bad="board"),
            lambda b: b["items"].append(b["items"][0]),
            lambda b: b["items"][1].update(icon="x" * 17),
            lambda b: b.update(extra="unknown"),
        ):
            bad = deepcopy(self.payload)
            change(bad)
            with self.assertRaises(HTTPException) as err:
                with db.transaction(self.db, str(self.state["revision"])) as conn:
                    backup.restore(conn, bad)
            self.assertEqual(err.exception.status_code, 422)
            self.assertEqual(self.client.get("/api/state").json(), self.state)


class FileTests(TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / "local.db"
        db.initialize(self.path)

    def test_daily_during_write(self):
        with db.transaction(self.path, "0"), ThreadPoolExecutor(2) as pool:
            first, second = pool.map(backup.daily, [self.path, self.path])
        self.assertEqual(first, second)
        with db.transaction(first) as conn:
            self.assertEqual(db.revision(conn), 0)
        self.assertEqual(first, backup.daily(self.path))
        with db.transaction(first) as conn:
            self.assertEqual(db.revision(conn), 0)
        with patch.object(backup, "date") as clock:
            for n in range(1, 10):
                clock.today.return_value = date.today() + timedelta(days=n)
                backup.daily(self.path)
        self.assertEqual(len(list(first.parent.glob("*.bak"))), 7)
        self.assertFalse(first.exists())

    def test_failed_migration_rolls_back(self):
        sql = self.path.with_name("bad.sql")
        sql.write_text("CREATE TABLE unexpected (id); INVALID SQL;", encoding="utf8")
        with db.transaction(self.path) as conn:
            before = conn.execute("PRAGMA user_version").fetchone()[0]
        with patch.object(Path, "glob", return_value=[sql] * (before + 1)):
            with self.assertRaises(sqlite3.OperationalError):
                db.initialize(self.path)
        with db.transaction(self.path) as conn:
            self.assertEqual(conn.execute("PRAGMA user_version").fetchone()[0], before)
            self.assertFalse(conn.execute("SELECT 1 FROM sqlite_master WHERE name='unexpected'").fetchone())
