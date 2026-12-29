"""Exercise the real stdio adapter and a loopback Nest server, never personal data."""
import asyncio
from pathlib import Path
import socket
from tempfile import TemporaryDirectory
from threading import Thread
import unittest

import httpx
import uvicorn

from backend.app import create_app
from tests.mcp_client import chat, call


class Chat(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.directory = Path(folder.name)
        self.sock = socket.socket()
        self.addCleanup(self.sock.close)
        self.sock.bind(("127.0.0.1", 0))
        self.port = self.sock.getsockname()[1]

    async def start(self):
        app = create_app(self.directory / "service.db")
        server = uvicorn.Server(uvicorn.Config(app, log_level="error", access_log=False))
        thread = Thread(target=server.run, kwargs={"sockets": [self.sock]}, daemon=True)
        thread.start()

        async def shutdown():
            server.should_exit = True
            await asyncio.to_thread(thread.join, 5)
            self.assertFalse(thread.is_alive())

        self.addAsyncCleanup(shutdown)
        async with asyncio.timeout(5):
            while not server.started:
                await asyncio.sleep(0.01)
        return await self.enterAsyncContext(httpx.AsyncClient(
            base_url=f"http://127.0.0.1:{self.port}/api/", trust_env=False))

    async def test_paths_move_and_stale_revision(self):
        api = await self.start()
        async with chat(self.port, self.directory) as client:
            tools = await client.list_tools()
            self.assertEqual({t.name for t in tools.tools},
                             {"search_items", "get_item", "create_item", "move_item", "set_value"})
            first = await call(client, "search_items", query="")
            self.assertEqual(first["revision"], 0)
            a = await call(client, "create_item", name="Work", revision=0)
            b = await call(client, "create_item", name="University", revision=a["revision"])
            x = await call(client, "create_item", name="תרגיל OS", parent_id=a["id"], revision=2)
            y = await call(client, "create_item", name="תרגיל OS", parent_id=b["id"], revision=3)
            found = await call(client, "search_items", query="תרגיל os")
            self.assertTrue(found["ambiguous"])
            self.assertEqual({r["id"]: r["path"] for r in found["results"]},
                             {x["id"]: ["Work", "תרגיל OS"], y["id"]: ["University", "תרגיל OS"]})
            wrong = await client.call_tool("create_item", {"parent_id": "תרגיל OS", "name": "X",
                                                            "revision": found["revision"]})
            self.assertTrue(wrong.isError)
            child = await call(client, "create_item", parent_id=x["id"], name="Draft", revision=4)
            stale = await client.call_tool("move_item", {"item_id": x["id"], "parent_id": b["id"],
                                                         "revision": found["revision"]})
            self.assertTrue(stale.isError)
            self.assertIn("409", stale.content[0].text)
            info = await call(client, "get_item", item_id=x["id"])
            self.assertEqual(info["item"]["parent_id"], a["id"])
            self.assertEqual(info["children"][0]["id"], child["id"])
            moved = await call(client, "move_item", item_id=x["id"], parent_id=b["id"],
                               before_id=y["id"], revision=info["revision"])
            self.assertEqual(moved["revision"], 6)
            detail = await call(client, "get_item", item_id=child["id"])
            self.assertEqual([p["id"] for p in detail["breadcrumbs"]], [b["id"], x["id"]])
            snapshot = (await api.get("state")).json()
            self.assertEqual([i["id"] for i in snapshot["items"] if i["parent_id"] == b["id"]],
                             [x["id"], y["id"]])
            self.assertFalse((self.directory / "forbidden.db").exists())

    async def test_field_identity_and_conflicts(self):
        api = await self.start()
        async with chat(self.port, self.directory) as client:
            item = await call(client, "create_item", name="Assignment", revision=0)
            res = await api.post("fields", json={"kind": "number", "label": "Points"},
                                 headers={"If-Match": "1"})
            res.raise_for_status()
            info = await call(client, "get_item", item_id=item["id"])
            field = info["fields"][0]["id"]
            ids = {"item_id": item["id"], "field_id": field}
            result = await call(client, "set_value", **ids, value=0, revision=info["revision"])
            self.assertEqual(result["revision"], 3)
            for rev, val in [(2, 50), (3, False), (3, "42")]:
                error = await client.call_tool("set_value", dict(ids, revision=rev, value=val))
                self.assertTrue(error.isError)
            row = (await api.get("items/" + item["id"])).json()
            self.assertEqual(row["item"]["values"], {field: 0})
            await call(client, "set_value", **ids, value=None, revision=3)
            self.assertEqual((await call(client, "get_item", item_id=item["id"]))["item"]["values"], {})
            stale = await api.post("undo", json={}, headers={"If-Match": "3"})
            self.assertEqual(stale.status_code, 409)

    async def test_status_uses_the_current_parent_and_option_ids(self):
        api = await self.start()
        async with chat(self.port, self.directory) as client:
            course = await call(client, "create_item", name="OS", revision=0)
            item = await call(client, "create_item", name="Report", revision=1,
                              parent_id=course["id"])
            res = await api.post("fields", headers={"If-Match": "2"}, json={
                "owner_id": course["id"], "kind": "status", "label": "Status",
                "options": [{"label": "Open"}, {"label": "Done", "is_done": True}]})
            res.raise_for_status()
            info = await call(client, "get_item", item_id=item["id"])
            field, = info["fields"]
            done = next(o["id"] for o in field["options"] if o["is_done"])
            ids = dict(item_id=item["id"], field_id=field["id"], revision=info["revision"])
            invalid = await client.call_tool("set_value", dict(ids, value="Done"))
            self.assertTrue(invalid.isError)
            changed = await call(client, "set_value", **ids, value=done)
            current = await call(client, "get_item", item_id=item["id"])
            self.assertEqual(current["item"]["values"], {field["id"]: done})
            await call(client, "move_item", item_id=item["id"], parent_id=None,
                       revision=changed["revision"])
            moved = await call(client, "get_item", item_id=item["id"])
            self.assertEqual(moved["fields"], [])
            self.assertEqual(moved["item"]["values"], {})

    async def test_offline_never_creates_a_database(self):
        # The port is reserved but has no listening service.
        async with chat(self.port, self.directory) as client:
            for tool, data in [("search_items", {"query": "x"}),
                               ("create_item", {"name": "test", "revision": 0})]:
                result = await client.call_tool(tool, data)
                self.assertTrue(result.isError)
                self.assertIn("unavailable", result.content[0].text.lower())
        self.assertFalse(list(self.directory.rglob("*.db*")))
