-- Up Migration
ALTER TABLE tasks
  ADD COLUMN parent_id INTEGER REFERENCES tasks(id) ON DELETE CASCADE,
  ADD CONSTRAINT tasks_not_own_parent CHECK (parent_id <> id);

CREATE INDEX idx_tasks_parent_id ON tasks(parent_id);

-- A foreign key alone permits cycles within one multi-row INSERT.
-- Require parent-first insertion and keep each edge fixed thereafter.
CREATE FUNCTION guard_task_parent() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.parent_id IS DISTINCT FROM OLD.parent_id OR NEW.id <> OLD.id THEN
      RAISE EXCEPTION 'Task identity and parent are immutable' USING ERRCODE = '23514';
    END IF;
  ELSIF NEW.parent_id IS NOT NULL AND NEW.parent_id <> NEW.id
    AND NOT EXISTS (SELECT 1 FROM tasks WHERE id = NEW.parent_id) THEN
    RAISE EXCEPTION 'Parent task must already exist' USING ERRCODE = '23503';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER tasks_guard_parent
  BEFORE INSERT OR UPDATE OF parent_id, id ON tasks
  FOR EACH ROW EXECUTE FUNCTION guard_task_parent();

-- Down Migration
DROP TRIGGER tasks_guard_parent ON tasks;
DROP FUNCTION guard_task_parent();
ALTER TABLE tasks DROP COLUMN parent_id;
