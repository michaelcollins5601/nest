CREATE TABLE workspace (
    id INTEGER PRIMARY KEY CHECK(id = 1),
    revision INTEGER NOT NULL
);
INSERT INTO workspace VALUES (1, 0);

CREATE TABLE items (
    id TEXT PRIMARY KEY,
    parent_id TEXT REFERENCES items(id),
    name TEXT NOT NULL,
    position INTEGER NOT NULL,
    trashed_at TEXT
);
CREATE INDEX siblings ON items(parent_id, position);
