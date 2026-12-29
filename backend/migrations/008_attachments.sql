-- Immutable bytes stay out of revision snapshots and undo deltas.
CREATE TABLE file_data (
    id TEXT PRIMARY KEY,
    data BLOB NOT NULL
);
CREATE TABLE attachments (
    id TEXT PRIMARY KEY REFERENCES file_data(id),
    item_id TEXT NOT NULL REFERENCES items(id),
    position INTEGER NOT NULL,
    name TEXT NOT NULL,
    mime TEXT NOT NULL,
    size INTEGER NOT NULL,
    display TEXT NOT NULL,
    width INTEGER NOT NULL,
    align TEXT NOT NULL,
    text TEXT NOT NULL
);
CREATE INDEX attachment_order ON attachments(item_id, position);
