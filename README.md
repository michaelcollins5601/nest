# Nest

A local, single-user workspace for named items. Enter course names one after another, add a numeric column when you need it, then open a course and arrange its assignments on a board. The outline, table and board share the same items.

## Explore a sample workspace

Seven tasks, four views. Click the festival board to see which team owns each task, or open the list and gallery below.

[![Lantern Festival board with two tasks to do, two in progress and three done. Click for the table.](docs/demo/ember-dark/board.png)](docs/demo/ember-dark/table.png)

<details>
<summary><strong>Table</strong> · Compare teams and statuses here</summary>

![The same seven tasks grouped into rows with status and team columns](docs/demo/ember-dark/table.png)

</details>

<details>
<summary><strong>List</strong> · See the original task order</summary>

![Festival tasks in capture order, starting with Print event maps](docs/demo/ember-dark/list.png)

</details>

<details>
<summary><strong>Gallery</strong> · Browse tasks as cards</summary>

![Festival cards showing each task’s status and team](docs/demo/ember-dark/gallery.png)

</details>

**Use main for the complete application.** Milestones 1–6 are integrated. The frontend and backend branches preserve the original milestones 1–3 split. See the [roadmap](docs/plan.md) and [local API](docs/api.md).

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

- Choose List, Table, Board or Gallery to keep that layout as you move between collections, go back or forward, and reload. Each open browser tab keeps its own layout. New tabs start with the last choice in this browser. Switching layouts preserves items, hierarchy, values and field definitions. Board starts with a single All items lane. Opening it never creates a status field.
- Type a name and press Enter. Press Escape to dismiss the next input. Click a name to open it or its chevron to expand. Click the breadcrumb to go back up. Each branch remembers its unfinished add line in the current tab until you submit it, dismiss it with Escape or reload.
- On a Mac, use the browser's usual two-finger Back and Forward gestures over the page or sidebar. The directions follow your system settings in both languages. On a touchscreen, swipe with one finger. In Hebrew, swipe left to go back and right to go forward. In English, the directions reverse. Swipes inside a table scroll its columns.
- Drag a table heading to move the entire column, including Name. Name stays frozen while it is first. The field order also applies to List, Board, Gallery and the item editor. Drag the labels in Visible fields or in the editor to change that order. Drag a choice in the field editor and save to reorder its menu.
- Drag a name in Table, an item in the sidebar or List, or a Gallery card to change the shared item order. Drag a Board lane by its heading to place it independently of the field’s choice menu. Choose Manual order under Sort to rearrange items within a group. On touch screens, hold briefly before dragging. Escape cancels a drag. Use Alt/Option with the arrow keys on focused headers or item names to move one position.
- Drag view tabs, pinned shortcuts and smart view buttons to rearrange them in this browser. In smart views, drag results within a group or drag a source heading to move a whole group. Manual order stays local to that view in this browser. Choose Date or Name under Sort to return to automatic sorting.
- In List, open Layout and choose List details. Single line aligns values across rows and keeps child counts beside names. Hover over a value for its field name. Select +N to reveal fields that do not fit. Minimal hides field values and notes. Expanded shows labeled values below each name. This choice stays with the collection in List.
- In List, use F2 to edit. While editing, Tab indents under the previous sibling and Shift+Tab outdents. Drag onto the middle of a row to nest, or near an edge to reorder. The item menu also supports moves, rename and recoverable trash.
- Right-click an item in any view or the sidebar to edit it. Keyboard users can focus the name and press Shift+F10. On touch screens, open the item and tap its page title. Name, icon, notes and changed field values save together.
- Click **Start writing…** below an item’s title to add a plain note, even without files. Click an existing note to edit it on the page or in any of the four views. Enter or clicking away saves, Shift+Enter adds a line, and Escape cancels.
- Open any item and use the paperclip by its title, drop files on the page, or paste a screenshot. Attach up to 25 MiB at a time. Click an image or PDF to view it in Nest. Other files download when clicked.
- Hover over an image and drag any corner to resize it proportionally. Drag outward from a thumbnail to turn it into an inline preview. Release to save, or press Escape to cancel.
- Write plain text above and below the files. To write between two files, open the first file’s … menu and choose **Write below file**. Drag files or use Alt/Option and the arrow keys to reorder them. The menu also moves a file across nearby text, switches between a card and an inline preview, and adjusts preview width and alignment. Removing a file keeps the surrounding text. Undo restores the file.
- Pin an item from its heading or editor, or pin a saved smart view from its heading. Shortcuts appear above the tree. These preferences stay in this browser. Trashed branches disappear from the shortcuts until restored.
- Use Add field in any layout or the plus in the Table header to add a field for direct children. Choose text, number, date, checkbox, select, status, multi-select, URL or related items. Use the pencil in Visible fields or click a Table field heading to rename a field, change its type or move it to Trash. Empty fields can change freely. Populated status and select fields can switch between those two types or become multi-select. Choice fields can also become plain text. Incompatible changes are blocked. Previous field values stay with moved items.
- Trash shows items and fields together, with their original locations. Use Restore on a row to return it to its parent or table. Deleting all fields in Trash requires confirmation and removes their values across the workspace. Items stay in place. Undo restores the fields and their values in one step.
- The toolbar starts hidden in all four layouts. Use the sliders button beside the layout tabs to show or hide it. Nest remembers your choice per collection in this browser. An orange dot indicates an active filter when the toolbar is hidden.
- Filter by one exact value, sort by name or a field and group by a field. These choices carry across all four layouts for this collection in this browser. Clear a filter to see hidden matches again. Sorting preserves the previous manual order.
- Each layout remembers its own Visible fields and Layout settings for this collection in this browser. Adjust density, empty groups, Table column width or Board and Gallery card size. Board shows empty choices by default so you can drop cards into them. Related items stay in their original locations.
- Designate a status or checkbox as the completion field to show progress above the items in every collection view and on the collection's gallery card. Only direct children count toward progress.
- Smart views in the sidebar combine items across branches. Open Filters to choose a scope, map dates or options, set the start of the week and save a named view. Today and This week use designated due dates by default. When none exist, Nest suggests fields with common deadline labels. Waiting and Urgent suggest matching options such as Waiting and High. Check the suggested mappings before saving. Results open and edit the original items. Change a status directly or use the circle to complete an item when the completion target is clear. The calendar arrow sets the displayed date field to tomorrow. If two mapped fields match the same date, choose which one to change. To plan work independently of deadlines, map a separate work date in a saved view.
- For a Kanban board, use an existing status field or create one with Add field, then choose it under Group by. Any field can define groups. Board shows them as lanes and the other layouts show sections. Choose No grouping to remove the grouping across all four layouts.
- Use a group’s plus to create an item with that value. Dragging an item into a different group updates its field while keeping its parent. For multi-select and related items, each distinct combination forms a group. Moving between groups replaces that entire selection. The Board card menu also lets you change lanes or adjust manual order.
- Cmd/Ctrl+K searches names, notes and active text fields. Name matches appear first. Content matches show a highlighted preview. Use arrow keys and Enter to open a result. Press / on an empty add line for view and field commands. Settings at the bottom of the sidebar controls Hebrew or English, light/dark/system, twelve palettes and row density. The previews match the current light or dark appearance. Preferences are per browser origin. Custom field labels remain as entered.
- A visible tab checks the workspace revision every 2.5 seconds and when you return to it. It defers updates during edits. If another client wins a race, review the conflict before retrying. Undo and redo affect the shared workspace, so Nest asks before applying them to an update it just received from elsewhere.

## Data and boundaries

The SQLite database defaults to `~/Library/Application Support/Nest/nest.db` on macOS and `~/.local/share/nest/nest.db` elsewhere. Override with NEST_DB_PATH. Keep this file out of source control. Only run on a trusted local machine. There are no accounts or network sharing features.

### Undo and redo

The two header arrows work across views and restarts. Use Cmd/Ctrl+Z and Cmd/Ctrl+Shift+Z outside text controls. An edit after Undo clears the redo stack. Actions include view switches and field changes. Browser preferences such as filters, sorting, grouping and layout settings are outside the undo history. The history is local to the shared workspace, including other tabs. Reload stale tabs before editing.

### Backup and recovery

- On the first workspace load or write each local day, Nest saves a SQLite copy in the database directory under `backups/`. It retains the seven most recent daily files. A first daily snapshot may be empty on a new installation. A separate `.pre-v*.bak` copy preserves the latest pre-upgrade state. A disk failure can affect every local copy.
- In Settings, export JSON to an independent drive. It includes items, trash, attached files, text, fields, options, values and views. Browser preferences and undo history stay local. Treat backup files as private. The local database and its daily copies also retain removed files for undo.
- To restore JSON, select Import JSON, check the item count and confirm replacement. Nest validates the document against a temporary database and commits the replacement atomically. It resets history and keeps a `.before-import-*.bak` SQLite copy beside the database. Close other Nest tabs before restoring.
- To inspect a SQLite backup, stop the server, copy the backup into a new folder as `review.db`, then run `NEST_DB_PATH=/absolute/path/to/review.db .venv/bin/python main.py`. Check the data and export JSON. Stop the review server, start normally and import the verified JSON. Keep the original database and backup until satisfied.
- Use a recent Chrome for fully themed dropdown menus. Browsers without customizable select support use their native menus. The calendar supports direct day selection, arrow keys, month navigation, Today and Clear.

## Optional chat access (MCP)

Keep Nest running as usual. To connect Codex, run these commands from the Nest project directory. This is a one-time registration for the current Codex user.

```sh
.venv/bin/python -m pip install -r requirements-mcp.txt
codex mcp add nest -- "$PWD/.venv/bin/python" "$PWD/mcp_server.py"
codex mcp get nest
```

Open a new Codex session with the server enabled. For other MCP clients, use the absolute Python and script paths above as a stdio command and argument. If Nest uses a different port, give the adapter the same NEST_PORT environment variable, for example `codex mcp add nest --env NEST_PORT=8800 -- "$PWD/.venv/bin/python" "$PWD/mcp_server.py"`. To disconnect, run `codex mcp remove nest`.

Try “Find Algorithms in Nest and show the full paths” or “In Nest, add Review chapter 2 under University / Algorithms”. The assistant can search, read a single item, create a named item, move a branch or set an existing field. It should ask which path you mean when names overlap. Only the Nest app can manage backups, import data and change the field schema.

The adapter only calls the running loopback API. It cannot start Nest or create a fallback database. If disconnected during a write, verify the item before retrying. Tool results, including requested notes and matching text, are available to the chat client and may be sent to its model provider. Enable the connection only for a client you trust.

## Development

The optional Vite dev server at http://127.0.0.1:5173 proxies API requests to the running Python server at port 8786. Use a disposable NEST_DB_PATH for development. Rebuild after changing frontend code. With the virtual environment active, run the following checks.

```sh
python -m pip install -r requirements-dev.txt
python -m unittest discover -s tests -v
npm --prefix frontend run build
npm --prefix frontend run test:e2e
```

The browser suite uses installed Chrome and starts an isolated local server with a fresh temporary database on port 18436.
