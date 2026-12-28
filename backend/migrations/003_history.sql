CREATE TABLE history (
    id INTEGER PRIMARY KEY,
    delta TEXT NOT NULL,
    undone INTEGER NOT NULL DEFAULT 0 CHECK (undone IN (0, 1))
);
CREATE INDEX history_stack ON history(undone, id);
