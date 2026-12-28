"""Run Nest on loopback. All asset and data locations work independently of cwd."""

import os
import sys
from pathlib import Path

import uvicorn

from backend.app import DIST, create_app


def default_database() -> Path:
    if sys.platform == "darwin":
        return Path.home() / "Library/Application Support/Nest/nest.db"
    return Path.home() / ".local/share/nest/nest.db"


def main():
    if not (DIST / "index.html").is_file():
        sys.exit("Missing Nest assets. Run npm --prefix frontend ci and npm --prefix frontend run build.")
    db_path = Path(os.environ.get("NEST_DB_PATH", default_database())).expanduser()
    port = int(os.environ.get("NEST_PORT", "8786"))
    uvicorn.run(create_app(db_path), host="127.0.0.1", port=port, access_log=False,
                proxy_headers=False, log_level="info")


if __name__ == "__main__":
    main()
