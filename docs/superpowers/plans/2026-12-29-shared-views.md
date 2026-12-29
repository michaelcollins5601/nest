# Shared collection views implementation plan

**Goal** — Show the same collection through List, Table, Board and Gallery with a common toolbar and independent presentation settings.

**Architecture** — Derive filtered, ordered groups once from the current collection's direct children. Keep presentation preferences in this browser by collection and layout. Use the existing transactional item and drop routes for explicit edits.

**Tech stack** — React 19, TypeScript, FastAPI, SQLite, unittest and Playwright.

## Global Constraints

- Share items, hierarchy, fields, values, actions, filtering, sorting and grouping. Initial grouping is off, including on Board. Never create a field on navigation.
- Save visibility, density, sizes and empty group display per layout. Preserve existing gallery visibility, board lane order, table controls, outline nesting, item menus, drafts, smart views and Hebrew / English navigation.
- Keep existing data, APIs, undo and backup support. Run tests on temporary databases. Leave unrelated local edits intact.

## Review Focus

- An empty workspace should show one usable board lane without creating a field.
- Zero, false and unset must stay distinct during grouping, filtering and writes.
- A missing or archived grouping field must leave a usable layout and clear stale draft targets.
- Filtering and sorting must preserve manual order. Hidden fields must survive column reordering.
- Empty lanes must still be available as drop targets when enabled. A drop must never silently move an item to another parent.

## Task 1 — Explicit field creation and atomic edits

Files: backend/views.py, backend/fields.py, backend/items.py, tests/test_board.py, tests/test_order.py, tests/test_relations.py.

- [x] Test that `PUT /views/root` leaves fields empty, that changing a field keeps Board selected, and that drops preserve typed values and roll back on bad destinations.
- [x] Run `.venv/bin/python -m unittest tests.test_board` to see the old implicit setup and restricted drops fail.
- [x] Retain the existing view payload and option IDs. Validate group values via `set_cell` and create fields explicitly in fixtures. Keep option display order independent from the dropdown.
- [x] Run `.venv/bin/python -m unittest discover` and check the full suite.

## Task 2 — Shared pipeline and toolbar

Files: frontend/src/App.tsx, shared.ts, features/Collection.tsx, collectionModel.ts, CollectionTools.tsx, collection.css, frontend/tests/collection.spec.ts.

- [x] Add browser tests for no implicit status, per-view visibility, shared grouping, filter and numeric sorting across tabs and reload. Run against the previous build and verify failures.
- [x] Implement a collection-scoped projection with typed group values, one group per item and a fallback for stale settings. Provide ordered items, visible fields and group actions to each layout. Keep the sidebar and editor on the complete data.
- [x] Expose field creation and editing, filter, sort, group and layout controls in both languages. Store settings locally. Keep table width, card size, density and empty groups independent.
- [x] Build and run the collection tests with the isolated Playwright server.

## Task 3 — Layout integration and regression checks

Files: frontend/src/features/{Board,Gallery,Outline,Table}.tsx, reorder.ts, view styles, frontend/tests/*.spec.ts, README.md and docs/api.md.

- [x] Exercise explicit status creation and grouping in existing lane tests. Cover drag across groups, group creation, visibility, order, empty groups, stale settings and narrow layouts.
- [x] Render one ungrouped board lane, grouped board columns, and labeled sections in other layouts. Use the same group value for drop and inline creation. Preserve keyboard editing, visible column order and nested list operations.
- [x] Update usage and API documentation. Run `npm --prefix frontend run build`, `PATH="$PWD/.venv/bin:$PATH" npm --prefix frontend run test:e2e`, `.venv/bin/python -m unittest discover` and `git diff --check`. Inspect Hebrew and English layouts and review local changes without committing pre-existing work.

## Initial verification

- TypeScript and the Vite build passed. The complete Playwright run passed all 72 tests on a disposable workspace. A navigation test now waits for the saved view response before comparing revisions.
- The isolated release passed 46 server tests, including rollback, typed writes, full selection replacement and invalid relation targets. The shared checkout also passed 48 tests including separate attachment work.
- Reviewed Hebrew layouts on desktop and mobile and the English gallery. Reproduced the original three-card workspace on a temporary database and confirmed the ungrouped board created no fields.
- The initial isolated run used schema version 7. The workspace revision and full export were identical before and after activation. The integrated version includes the attachment migration to schema version 8.
