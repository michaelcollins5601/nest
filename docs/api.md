# Nest local wire contract

All routes under /api. GET /state and every successful mutation return the entire snapshot as JSON. Write If-Match as plain decimal revision. Errors have detail string. Null owner_id and parent_id refer to root. Collection filters, sorting, grouping and layout preferences stay in the browser. Server stores last view via PUT /views/{owner_id or root} with {kind}. POST /items allows optional client-supplied id (UUID for uncertainty) and optional field_id, option_id for creation within a group. POST /items/{id}/trash and /restore with {}. PATCH /items/{id} {name}. POST /items/{id}/move {parent_id,before_id}. POST /board/drop {item_id,field_id,option_id,before_id} nullable option_id and before_id. PUT /items/{id}/values/{field_id} {value}, null clears. POST /fields {owner_id,label,kind,options?:[{label,is_done?:boolean}]}, PATCH /fields/{id} {label?,archived?,options?:[{id?,label,is_done?,archived?}]} (include all prior options when editing options). Select and status values reference an option ID string.

Both group creation and drop keep the wire key `option_id` for compatibility. It carries the target field’s full value, including native numbers and booleans, strings, arrays of IDs for multi-select or relations, or null to clear. Both operations use the same field validation as cell edits. A drop updates the value and sibling position atomically within the current parent. Sorted views use the cell endpoint alone to preserve manual order.

GET /state shape:

```ts
type Kind='text'|'number'|'date'|'checkbox'|'select'|'status'|'multi'|'url'|'relation'
type Option={id:string,label:string,is_done:boolean,archived:boolean}
type Field={id:string,owner_id:string|null,label:string,kind:Kind,options:Option[],archived:boolean}
type Item={id:string,name:string,parent_id:string|null,position:number,trashed_at:string|null,values:Record<string,string|number|boolean|string[]>}
type Snapshot={revision:number,items:Item[],fields:Field[],views:Record<string,'list'|'table'|'board'|'gallery'>}
```

Include ALL items including trash (trashed_at on independent trash marks only). Use key 'root' for root view. NEST_DB_PATH and NEST_PORT env overrides for testing. Serve frontend/dist including history fallback.

## Milestone 4

Items now include note and icon strings. PATCH /items/{id} accepts name, icon (up to 16 characters), note and values keyed by field ID. Changes apply atomically. PUT /views/{owner} accepts optional lang (he or en) for compatibility and only records the selected layout. Board works without fields. Archiving the grouping field keeps the selected layout. Snapshots add can_undo and can_redo. POST /undo and /redo use the usual If-Match revision and an empty JSON object.

GET /search?q= returns one result per visible matching item with id, icon and a path array. Names rank first, followed by notes and active text fields belonging to the current parent. Content hits include preview with field (label or null for notes), before, match and after strings. GET /export returns a Nest version 1 JSON document. POST /import takes {confirm:true,data:document} with If-Match and returns the updated snapshot. Replacement resets history.

## Item attachments

The optional item property `attachments` holds an ordered list of files. Each entry has `id`, `name`, `mime`, `size` in bytes, `display`, `width`, `align` and `text`. The item note precedes the first attachment. Each file position has plain text after it. Searches include this text and filenames. Optional dimensions are stored separately for compact cards and inline previews. Only JSON exports include the Base64 file data. Older exports without attachments remain valid.

- POST `/items/{id}/attachments` accepts `{"files":[{"name":"example.txt","data":"SGk="}]}` with up to 25 MiB of decoded data in one atomic request.
- GET `/items/{id}/attachments/{file_id}` serves PNG, JPEG, WebP, GIF and PDF inline. Other types and requests with `?download=true` download the file.
- PATCH the same path with `text`, `display` (card or preview), `width` (20–100 percent of the available preview area), `height` (160–2000 pixels for PDFs), `card_width` (190–4096 pixels for compact cards), `align` (start, center, end), or a zero-based `position`. A position change keeps text in reading order and must be separate from a text edit. Send `shift` alone (above or below) to move across adjacent text.
- DELETE the same path with an empty JSON object to remove a file and join adjacent text. All writes require the current If-Match revision and support undo and redo.

## Milestone 5

PUT /views/{owner} also accepts gallery. Fields now support multi (array of option IDs), relation (array of target item IDs) and url (absolute HTTP or HTTPS). PATCH /fields/{id} accepts kind and role. A role is null, due for dates, or completion for a checkbox or status. Items with an explicit completion field and visible children expose computed progress with done and total counts. Conversion checks the whole column including retained and trashed values.

POST /query is read-only and accepts a JSON rule without If-Match. It returns revision and matches, each with an id and an optional date (null when absent). Dates use the server's local calendar. A rule has a preset (today, week, waiting, urgent), optional scope (ancestor item ID), field_ids, option_ids, auto_due, hide_done, week_start (0 for Sunday through 6 for Saturday), sort (date or name) and group (parent or none). With auto_due enabled and no explicit field IDs, date presets use due roles. Option presets match any selected option in the mapped fields.

POST /smart and PUT /smart/{id} take name and rule. DELETE /smart/{id} removes a view. Use If-Match for these operations. Snapshots and exported files include smart_views with id, name and rule. Older files default to an empty list.

POST /fields/empty-archive requires If-Match and `{"confirm":true}`. It removes all archived fields in the workspace, their options, cell values and relations, and their mappings in saved filters. Items, active fields and saved views remain. The entire operation is undoable in one step.

## Display order

- `POST /fields/order` accepts `{owner_id, ids}`. Include every active field ID for the owner and the built-in `"name"` exactly once. Use a null owner for the root.
- `POST /board/order` accepts `{field_id, ids}`. Include every active option ID for the status or single-select field and `"unassigned"` exactly once, including when that lane is hidden.

Both operations require If-Match and support undo. Order follows reading direction. Snapshots and backups store nullable integer `display_position` on fields and optional integer `display_position` on options. Name and Unassigned occupy position zero. Missing or null positions sort last in original order. Fields arrive in display order. The options array retains its choice order independently of board layout.

## Milestone 6 chat and refresh

GET /revision returns just the current workspace revision. GET /search returns revision and results from one transaction. GET /items/{id} includes the item, breadcrumbs, visible direct children (id and name), current editable fields with their options and the revision. A trashed branch is unavailable.

The optional stdio adapter exposes exactly five tools through the existing API.

| Tool | Arguments | Result |
| --- | --- | --- |
| search_items | query, including an empty string to list active items | revision, ambiguous, results with IDs and paths |
| get_item | item_id | item with current visible values, ancestor names and IDs, children, fields and revision |
| create_item | name, revision, optional parent_id and before_id | id and new revision |
| move_item | item_id, parent_id (null for root), revision, optional before_id | id and new revision |
| set_value | item_id, field_id, value, revision | id and new revision |

Use the exact IDs returned by reads. If several paths match, disambiguate before writing. Use the revision that informed the change. The adapter sends it as If-Match and surfaces HTTP 409 without retrying. Null clears a value. Use option IDs for select and status, arrays of IDs for multi-select and relations, ISO local dates, and native JSON types for booleans, numbers and text.
