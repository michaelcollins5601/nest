CREATE TABLE fields (
    id TEXT PRIMARY KEY,
    owner_id TEXT REFERENCES items(id),
    label TEXT NOT NULL,
    kind TEXT NOT NULL,
    archived INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE options (
    id TEXT PRIMARY KEY,
    field_id TEXT NOT NULL REFERENCES fields(id),
    label TEXT NOT NULL,
    position INTEGER NOT NULL,
    is_done INTEGER NOT NULL,
    archived INTEGER NOT NULL
);
CREATE INDEX choices ON options(field_id, position);
CREATE TABLE item_values (
    item_id TEXT NOT NULL REFERENCES items(id),
    field_id TEXT NOT NULL REFERENCES fields(id),
    value_json TEXT NOT NULL,
    PRIMARY KEY(item_id, field_id)
);
-- One remembered view per owner. The root has no item ID.
CREATE TABLE views (
    owner_key TEXT PRIMARY KEY,
    kind TEXT NOT NULL
);
