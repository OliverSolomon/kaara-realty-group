-- Each to-do keeps its own copy of its category's checklist (and the "suggest the website" hint), taken when the
-- to-do is made or moved to a category. Editing a category later only changes new to-dos.
-- NULL means no copy yet: the checklist is read from the category, as before. kaara_app already has table-level
-- SELECT, INSERT and UPDATE on todos (migration 0009), which covers the new columns.
ALTER TABLE todos
  ADD COLUMN checklist_def jsonb,
  ADD COLUMN publish_hint  boolean;

-- Freeze every existing to-do on its category's checklist as it is today.
UPDATE todos t
   SET checklist_def = c.checklist,
       publish_hint  = c.publish_hint
  FROM todo_categories c
 WHERE c.id = t.category_id;
