# Nest

A local, single-user workspace for named items. Enter course names one after another, add a numeric column when you need it, then open a course and arrange its assignments on a board. The outline, table and board share the same items.

**Use main for the complete application.** The frontend and backend branches contain the separate implementation work for milestones 1–3. See the [roadmap](docs/plan.md) and [local API](docs/api.md).

## Run locally

Tested on macOS with Python 3.13, Node 24 and Chrome. In the repository root, install dependencies and build once with internet access.

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
npm --prefix frontend ci
npm --prefix frontend run build
python main.py
```

Open [Nest](http://127.0.0.1:8786/). Stop the server with Ctrl+C. To start it again, run `.venv/bin/python main.py`. All UI assets, fonts and data are local. Set NEST_PORT to use another port.

## First session

- Type a name and press Enter. Press Escape to dismiss the next input. Click a name to open it or its chevron to expand. Click the breadcrumb to go back up.
- In List, use F2 to edit. While editing, Tab indents under the previous sibling and Shift+Tab outdents. Drag onto the middle of a row to nest, or near an edge to reorder. The item menu also supports moves, rename and recoverable trash.
- In Table, the plus in the header adds a field for direct children. Choose text, number, date, checkbox, select or status. Click a field heading to rename or archive. Previous field values stay with moved items.
- Board groups by a status field. A first board creates the field if needed and leaves existing items unassigned. Use a lane's plus to add directly there. Drag or open the card menu to change status or order. Edit lanes beside the grouping label.
- Cmd/Ctrl+K searches names. Settings controls Hebrew or English, light/dark/system, six palettes and row density. Preferences are per browser origin. Custom field labels remain as entered.
- A stale tab receives a conflict and reloads the workspace when it tries to write. Review the new state before retrying.

## Data and boundaries

The SQLite database defaults to `~/Library/Application Support/Nest/nest.db` on macOS and `~/.local/share/nest/nest.db` elsewhere. Override with NEST_DB_PATH. Keep this file out of source control. Only run on a trusted local machine. There are no accounts or network sharing features.

Before relying on personal data, stop the server and copy the database to a safe location. The app makes a pre-upgrade copy when migrating an existing database. Scheduled backups, full undo history, JSON import/export, smart views and MCP are future milestones.

## Development

The optional Vite dev server at http://127.0.0.1:5173 proxies API requests to the running Python server at port 8786. Use a disposable NEST_DB_PATH for development. Rebuild after changing frontend code. With the virtual environment active, run the following checks.

```sh
python -m pip install -r requirements-dev.txt
python -m unittest discover -s tests -v
npm --prefix frontend run build
npm --prefix frontend run test:e2e
```

The browser suite uses installed Chrome and starts an isolated local server with a fresh temporary database on port 18436.
