from unittest.mock import patch

from tests.support import Workspace


class Static(Workspace):
    def test_assets_and_navigation(self):
        dist = self.db.parent / "dist"
        assets = dist / "assets"
        assets.mkdir(parents=True)
        (dist / "index.html").write_text("app")
        (dist / "nest.svg").write_text("<svg/>")
        (assets / "script.js").write_text("script")
        with patch("backend.app.DIST", dist):
            self.restart()
            self.assertEqual(self.client.get("/items/abc").text, "app")
            self.assertEqual(self.client.get("/nest.svg").text, "<svg/>")
            self.assertEqual(self.client.get("/assets/script.js").text, "script")
            self.assertEqual(self.client.get("/api/bad").status_code, 404)
            self.assertEqual(self.client.get("/nest.db").text, "app")
