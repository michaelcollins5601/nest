-- Position zero is the virtual Name column or Unassigned lane. Unpositioned
-- fields and choices follow manually ordered ones in their original order.
ALTER TABLE fields ADD COLUMN display_position INTEGER CHECK (display_position <> 0);
ALTER TABLE options ADD COLUMN display_position INTEGER CHECK (display_position <> 0);
