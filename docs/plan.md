# Nest Implementation Plan

**Goal** — Type a name immediately. Decide later whether that item needs children, a deadline, a board, or nothing else.

**Architecture** — One local FastAPI process serves the built React app and a same-origin JSON API. Python owns all writes to one SQLite file. The future MCP adapter calls the same API.

**Tech stack** — Python, FastAPI, Uvicorn, standard-library sqlite3, React, TypeScript, Vite, Tailwind CSS. Introduce dnd-kit when the board arrives.

**Spec** — [Product and design brief](#product-and-design-brief) in this document. Milestones 1–4 are integrated on main. The original design notes and checklist below are planning references. See the [README](../README.md) for shipped behavior and setup.

## Global constraints

- One person, one computer, one local site. Bind to 127.0.0.1:8786. Bundle fonts, icons and scripts locally. Once built, Nest runs offline with Python alone.
- A nonblank name is the only required input. Allow duplicate names. A new database starts empty. Use synthetic examples only in tests and demos.
- Every view edits the same item by ID. No course, task, board or folder types. No required setup wizard. No fixed product limit on nesting.
- Support Hebrew RTL and English LTR, keyboard and pointer, light and dark. Keep user text independent of interface direction.
- No import, account, cloud sync, desktop wrapper, background worker, ORM or second service in this release.

## Review focus

1. Pressing Enter while composing text, then blurring, must never duplicate an item (T1).
2. Reparenting under a descendant must leave every sibling position intact (T2).
3. A move between parents with equally named fields must preserve both field identities (T3).
4. A dropped connection after a successful drop must not lose the original order or silently replay an edit (T4).
5. A second tab or MCP edit must never be overwritten by stale undo (T5, T9).

## Product and design brief

A student can jot down three course names between classes and organize them later. The decisive moment is switching an existing list to a board while the original, unclassified items remain visible. The approved mockup establishes the tree, breadcrumb, palette-driven selection and interchangeable views. Replace its multi-field creation dialog with a single inline caret.

### What the first session feels like

1. On an empty screen type **University**, press Enter, open it, then type **Operating Systems**, **Algorithms** and **Probability** on successive lines. Press Escape to close the spare input. Everything survives a reload.
2. Add a numeric **Credits** column to University. Set one value. Open Operating Systems and enter **Assignment 12** and **Read chapter 6**. Neither inherits Credits.
3. Select Board inside Operating Systems. Both items appear under **Unassigned**. Drag Assignment 12 to **In progress**, open it and add **Test edge cases**. Switch back to Table. The status and child count follow the same assignment.
4. Create **Garden club → Spring planting → Order seeds** alongside University. Give both branches due dates. A later **This week** view edits the original items across both branches and shows each path.

### Interaction rules

- Enter commits exactly once and opens the next sibling input. Escape discards only uncommitted text. Empty input creates nothing. While editing the outline, Tab nests under the preceding sibling and Shift+Tab lifts one level after the old parent. Elsewhere Tab navigates normally. Provide equivalent menu actions.
- A disclosure arrow expands a branch. The name opens the item. F2 or the item menu renames it. Browser Back restores the previous view, scroll and focus. Cmd/Ctrl+K opens search. Slash opens field and view actions only on an empty line. Keep normal text undo inside inputs.
- The empty item shows its title and a single add line. Opening a leaf never creates children. Show optional notes and icons on demand. Expose actions on keyboard focus and through a visible menu on touch.
- A board groups direct children by a selected status field. Offer three initial lanes, To do, In progress and Done. Derive Unassigned from missing values and hide it when empty. Choosing Board alone never writes a status value. Adding in a named lane uses that explicit context. Clearing the status returns the item to Unassigned. Completion is an option flag, independent of child completion.
- Remember the last view per parent. Switching views preserves IDs, field values and manual order. Mark sorted views clearly and disable manual reordering until sorting is cleared. A cross-lane drop in a sorted board changes only the group value.

### Visual direction

Use careful Hebrew typography, visible focus and restrained feedback. Give Nest a compact workspace of its own. A thin branch guide connects related rows. The selected branch and active view share the selected accent. Keep other chrome quiet. Use small line icons, labels and shapes alongside status colors. Reserve cards for board and gallery items.

| Element | Initial Iris example (Ember is the default) |
| --- | --- |
| Light | Paper #FFFFFF, rail #F6F6FB, ink #202135, focus #6044CA, selection #EEEAFE |
| Dark | Paper #1C1D28, rail #161721, ink #F3F2FA, focus #BCAEFF, selection #332C52 |
| Type | Local Heebo, 28/36 page title, 16/24 item, 14/20 metadata. Tabular digits for dates and grades |
| Geometry | 232px collapsible rail, 40px rows, 16px indent, 12px lane gaps, 10px card radius, 2px focus ring |
| Feedback | Show insertion line and destination before drop. 140ms transitions, instant with reduced motion. No success toast on ordinary autosave |
| Small screens | Below 900px collapse the rail. Below 600px stack lanes, keep Move available, use 44px touch targets. Allow table-only horizontal scroll with the name column pinned |

Check 390, 768 and 1440px. Include an empty workspace, a long mixed-direction title with numbers, a deep path, empty lanes, a failed save and a dense list. Use logical CSS properties, isolate user strings with bdi or dir=auto and mirror directional icons only.

## Delivery map

| Milestone | Tasks | Usable outcome |
| --- | --- | --- |
| M1 · Capture | T1–T2 | A persistent outline with navigation, move and recovery |
| M2 · Organize | T3 | Optional fields and an editable table |
| M3 · Board | T4 | The first end-to-end version to try with sample content |
| M4 · Daily use | T5–T6 | Safe revisions, backups, search and visual QA before trusting personal data |
| M5 · Perspectives | T7–T8 | Gallery, advanced fields, relations and live cross-branch views |
| M6 · Chat | T9 | Local MCP access to the same items |

**Decision after M3** — Run the first three steps of the session above without a tutorial. If any item needs classification to be created, if switching views hides it, or if moving it requires retyping, fix that problem before adding more features.

## Contracts and ownership

All paths below are proposed relative to a new Nest project. Create files only when their task begins.

| Path | Responsibility |
| --- | --- |
| main.py, requirements.txt | Start Uvicorn with one local process. Report missing build or occupied port clearly |
| backend/app.py, backend/db.py, backend/migrations/*.sql | App factory, HTTP boundary, connections, schema upgrades |
| backend/{items,fields,views,history,backup}.py | Domain operations, parameterized SQL, transactions |
| frontend/src/{App.tsx,api.ts,theme.css,strings.ts} | Navigation, typed fetch, tokens, translations |
| frontend/src/features/ | Outline, table, board, search and gallery components |
| tests/, frontend/tests/ | Temporary SQLite files and browser tests against a disposable local server |
| mcp_server.py | Optional standard-input/output adapter in M6 |

### Minimal data model

- **M1** — items(id, parent_id, name, position, trashed_at), workspace(revision). Use stable UUID strings, null parent for the root and contiguous sibling positions. Edit one affected sibling set per parent in a transaction. Enable foreign keys on each connection. Walk ancestors iteratively, and render only expanded paths.
- **M2** — fields(id, owner_id, label, kind, role), options(id, field_id, label, position, is_done), item_values(item_id, field_id, value_json), views(id, owner_id, kind, settings_json), active_view(owner_id, view_id). Use a unique pair for each item value. Treat absent values separately from false and zero. Schema changes use numbered SQL files and a backup before upgrading an existing database.
- A parent defines fields for its immediate children. Moving an item keeps its own subtree and values. Mark incompatible values as previous fields in item details. Moving back restores them. Never map by label alone. Archive populated fields and options until restored or explicitly reassigned.
- **M4+** — Store reversible changes by affected ID, not entire databases. Add relations(source_id, field_id, target_id) in M5. A relation never changes parentage. Saved queries store rules, never copies of their results.

### Local API

Use /api for JSON. GET /api/items?parent_id=… returns direct children with IDs, positions and a workspace revision. Omit parent_id for roots. GET /api/items/{id} includes breadcrumbs. POST /api/items accepts only name as required data, with optional parent_id and placement. PATCH /api/items/{id} renames. POST /api/items/{id}/move accepts parent_id and before_id (null appends). Use explicit trash and restore actions.

All mutations send the last observed revision via If-Match. In one transaction check it, validate references, apply the whole change, increment the revision and return it. A stale write returns 409 with no changes. Serialize UI writes, preserve local drafts on failure and reload canonical state after an uncertain response. Do not blindly retry a creation. Use same-origin JSON writes, validate Host and browser Origin, and keep CORS closed. No personal content in logs, fixtures or source control.

## Build checklist

For **each task**, write the named tests first, run them against the previous milestone and confirm the expected missing behavior. Implement the smallest change, rerun the same checks and the existing suite, then commit only the task files in the new project. Browser tests use Playwright as a development dependency. Python tests use unittest and temporary paths. Never point a test at the personal database.

### T1 · Capture and reload

- [ ] Create tests/test_items.py and frontend/tests/capture.spec.ts. Assert empty startup, name-only creation, duplicate names with distinct IDs, blank rejection, composition Enter followed by blur saving once, and persistence after restarting the server.
- [ ] Create main.py, requirements.txt, .gitignore, backend/app.py, backend/db.py, backend/migrations/001_items.sql and backend/items.py. Expose create_app(db_path: Path) and create_item(parent_id: str | None, name: str, revision: int) through the local API. Exclude databases, sidecars, backups and build output from Git.
- [ ] Add frontend/package.json, its lockfile, index.html, tsconfig.json, vite.config.ts, playwright.config.ts and the shared frontend files above. Build features/Outline.tsx with one inline input, both languages and system appearance. Serve frontend/dist after API routes. Document setup and restart in README.md.
- [ ] Verify an offline restart with python main.py after building once. Commit “Capture named items locally”.

### T2 · Navigate and rearrange

- [ ] In tests/test_tree.py and frontend/tests/tree.spec.ts cover A → B → C, refusal to move A under C, unchanged order after rejection, moving B with C, first-row Tab, browser Back, trash and restore.
- [ ] Extend backend/items.py with move_item(id, parent_id, before_id, revision), rename, trash and restore. Hide descendants of a trashed ancestor. Restore the ancestor first when needed. Keep independent trash marks.
- [ ] Add features/Tree.tsx and navigation in App.tsx with /items/{id} deep links, disclosure, breadcrumbs, inline rename and keyboard/menu moves. Serve the app shell on valid deep links.
- [ ] Verify a deep link after refresh and undo an accidental removal via Trash. Commit “Navigate and move intact branches”.

### T3 · Add structure later

- [ ] In tests/test_fields.py and frontend/tests/table.spec.ts verify missing vs zero vs false, option renaming, duplicate field labels across parents, moving back, and switching List → Table → List without changing IDs.
- [ ] Add backend/migrations/002_fields.sql, backend/fields.py, backend/views.py and PUT /api/items/{id}/values/{field_id}. Add POST /api/fields, PATCH /api/fields/{id} and PUT /api/views/{id} for creation or update. Support text, number, checkbox, local date, single select and status. Validate by kind and owner. Clearing a cell removes its value.
- [ ] Build features/Table.tsx and features/ViewPicker.tsx. Edit cells inline, preview the affected child scope before adding columns and retain view settings. Display a recoverable draft when saving fails.
- [ ] Verify Credits appears on courses only. Commit “Add optional fields and table views”.

### T4 · Make the board useful

- [ ] In tests/test_board.py and frontend/tests/board.spec.ts check Unassigned, creating inside a lane, reorder, drop across lanes, keyboard move, status clear, server rejection and loss of the response after a successful write.
- [ ] Extend backend/views.py with POST /api/board/drop using item_id, field_id, option_id and before_id. Update status and placement atomically. On reorder, insert before the indicated sibling, preserving relative order for all other items.
- [ ] Add dnd-kit and features/Board.tsx. Use the same operation for drag and Move. Give each lane an inline add row. Reconcile uncertain saves by ID, roll back rejected drops and announce errors. Enable branch dragging in Tree.tsx through T2.
- [ ] Run the M3 decision exercise in Hebrew and English. Commit “Show the same items as a board”.

### T5 · Recover edits and protect personal data

- [x] Add tests/test_history.py and tests/test_backup.py. Round-trip a subtree, field change and board drop through undo/redo. Reject stale undo after a second client writes. Test corrupt input, backup during writes and rollback after a failed migration.
- [x] Add backend/migrations/003_history.sql and backend/history.py. Record each user action as one reversible operation in its transaction. Clear redo on divergent edits. Add undo/redo controls to App.tsx, respecting native text editing.
- [x] Add backend/backup.py. Make a consistent SQLite backup before upgrades and once per active day. Keep seven daily snapshots outside the repository plus the latest pre-upgrade copy. Provide versioned JSON export/import. Validate schema, hierarchy, IDs and references in a temporary database before any confirmed replacement. Keep the original until verification succeeds.
- [x] Restore into a different temporary path, compare IDs, order, views and values, then reopen. Document restore and same-disk limitations in README.md. Commit “Protect edits and verify recovery”.

### T6 · Find, read and edit comfortably

- [x] Add tests/test_search.py and frontend/tests/appearance.spec.ts. Find a mixed Hebrew/English title and two identical names on separate paths. Exercise both themes, direction changes, focus return, narrow layout and reduced motion.
- [x] Implement GET /api/search?q= in backend/items.py with case-folded name matching and path results. Add features/Search.tsx and preferences in App.tsx. Expose Cmd/Ctrl+K, slash actions, local theme override and language selection. Add optional item notes and icons via backend/migrations/004_details.sql.
- [x] Compare screenshots at all three brief widths. Test keyboard-only creation and movement, visible focus and retry with an unsaved draft. Commit “Polish bilingual daily use”.

### T7 · Gallery and richer fields

- [x] Add tests/test_relations.py and frontend/tests/gallery.spec.ts for multi-select, URL handling, a cyclic relation without tree recursion, archived targets and a childless progress indicator.
- [x] Extend backend/fields.py and add backend/migrations/005_relations.sql. Allow http/https links, multi-select option IDs and item references. Calculate progress from direct children and a designated completion field. Omit progress if there are no children or no completion rule.
- [x] Add features/Gallery.tsx with a choice of visible fields and the shared item editor. Verify editing a gallery item immediately updates its table. Commit “Add gallery and optional relationships”.

### T8 · Saved views across branches

- [x] In tests/test_queries.py and frontend/tests/smart.spec.ts cover different fields called Date, an item without a due date, Sunday and Saturday boundaries, midnight rollover, duplicate matches and an edit that removes a result.
- [x] Extend backend/views.py with POST /api/query. Store scope, filters, sort and grouping as validated rules. Match chosen field IDs or explicit roles such as due date and completion. Start with a configurable Sunday–Saturday local week. Exclude trashed branches and deduplicate by item ID.
- [x] Add features/SmartView.tsx with Today, This week, Waiting and Urgent presets. Let users map missing roles, show source paths and open the original. Verify a date change from Work immediately updates This week. Commit “Save live views across branches”.

### T9 · Chat access

- [ ] Add tests/test_mcp.py against a temporary running service. Assert search, ambiguity handling, creation, moving a subtree, stale writes and an unavailable server. Check that no fallback database appears.
- [ ] Add mcp_server.py and optional requirements-mcp.txt. Expose search_items, get_item, create_item, move_item and set_value by ID via the local API. On ambiguous names return candidate paths. Refresh the browser revision on focus and while visible. Keep backup replacement outside MCP.
- [ ] With a disposable workspace, create an assignment through MCP and change it in the browser. Check both clients see one ID. Document opt-in setup and commit “Connect chat to the local workspace”.

## Verification commands

Run from the future project root after dependency installation. The browser harness must start its own server with a temporary database and a separate port.

```sh
python -m unittest discover -s tests -v
npm --prefix frontend run build
npm --prefix frontend run test:e2e
```

Pass when the Python suite is green, the typed production build succeeds, the browser suite passes and a clean offline restart restores the last saved state. Keep a separate manual check for visual quality and backup recovery. These checks describe future implementation work.
