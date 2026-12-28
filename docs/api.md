# Nest M1–3 wire contract

All routes under /api. GET /state and every successful mutation return the entire snapshot as JSON. Write If-Match as plain decimal revision. Errors have detail string. Null owner_id and parent_id refer to root. Browser preferences (including current status grouping) are local. Server stores last view via PUT /views/{owner_id or root} with {kind}. POST /items allows optional client-supplied id (UUID for uncertainty) and optional field_id, option_id for lane create. POST /items/{id}/trash and /restore with {}. PATCH /items/{id} {name}. POST /items/{id}/move {parent_id,before_id}. POST /board/drop {item_id,field_id,option_id,before_id} nullable option_id and before_id. PUT /items/{id}/values/{field_id} {value}, null clears. POST /fields {owner_id,label,kind,options?:[{label,is_done?:boolean}]}, PATCH /fields/{id} {label?,archived?,options?:[{id?,label,is_done?,archived?}]} (include all prior options when editing options). Item values reference option ID string. GET /state shape:

```ts
type Kind='text'|'number'|'date'|'checkbox'|'select'|'status'
type Option={id:string,label:string,is_done:boolean,archived:boolean}
type Field={id:string,owner_id:string|null,label:string,kind:Kind,options:Option[],archived:boolean}
type Item={id:string,name:string,parent_id:string|null,position:number,trashed_at:string|null,values:Record<string,string|number|boolean>}
type Snapshot={revision:number,items:Item[],fields:Field[],views:Record<string,'list'|'table'|'board'>}
```

Include ALL items including trash (trashed_at on independent trash marks only). Use key 'root' for root view. Server DOES NOT auto-create a status field, UI will POST if needed. NEST_DB_PATH and NEST_PORT env overrides for testing. Serve frontend/dist including history fallback.
