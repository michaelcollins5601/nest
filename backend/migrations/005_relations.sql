ALTER TABLE fields ADD COLUMN role TEXT CHECK (role IN ('due', 'completion'));

-- A link has no effect on either item's parent or sibling position.
CREATE TABLE relations (
    source_id TEXT NOT NULL REFERENCES items(id),
    field_id TEXT NOT NULL REFERENCES fields(id),
    target_id TEXT NOT NULL REFERENCES items(id),
    position INTEGER NOT NULL,
    PRIMARY KEY(source_id, field_id, target_id),
    CHECK (source_id <> target_id)
);
