-- Up Migration
ALTER TABLE tasks
ADD COLUMN skill_generation_status TEXT NOT NULL DEFAULT 'not_required' CHECK (
    skill_generation_status IN (
      'not_required',
      'pending',
      'processing',
      'completed',
      'failed'
    )
  ),
  ADD COLUMN generation_group UUID,
  ADD COLUMN generation_attempts INTEGER NOT NULL DEFAULT 0,
  -- Earliest time another attempt may start, including recovery after a crash.
ADD COLUMN generation_next_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD CONSTRAINT assignment_requires_known_skills CHECK (
    developer_id IS NULL
    OR skill_generation_status IN ('not_required', 'completed')
  );
CREATE INDEX idx_generation_due ON tasks (generation_next_at, id)
WHERE skill_generation_status IN ('pending', 'processing');
-- Retain readable display names but match "Front end" with "Frontend".
ALTER TABLE skills
ADD COLUMN name_key TEXT GENERATED ALWAYS AS (
    LOWER(regexp_replace(name, '[[:space:]]+', '', 'g'))
  ) STORED;
-- Keep the oldest ID and move both sets of links before normalizing display names.
CREATE TEMP TABLE skill_merge ON COMMIT DROP AS
SELECT id,
  MIN(id) OVER (PARTITION BY name_key) AS canonical_id
FROM skills;
INSERT INTO task_skills (task_id, skill_id)
SELECT task_id,
  canonical_id
FROM task_skills
  JOIN skill_merge ON skill_id = id
WHERE id <> canonical_id ON CONFLICT DO NOTHING;
INSERT INTO developer_skills (developer_id, skill_id)
SELECT developer_id,
  canonical_id
FROM developer_skills
  JOIN skill_merge ON skill_id = id
WHERE id <> canonical_id ON CONFLICT DO NOTHING;
DELETE FROM skills USING skill_merge m
WHERE skills.id = m.id
  AND m.id <> m.canonical_id;
UPDATE skills
SET name = TRIM(regexp_replace(name, '[[:space:]]+', ' ', 'g'));
CREATE UNIQUE INDEX idx_skill_name_key ON skills (name_key);
-- Down Migration
ALTER TABLE skills DROP COLUMN name_key;
ALTER TABLE tasks DROP COLUMN skill_generation_status,
  DROP COLUMN generation_group,
  DROP COLUMN generation_attempts,
  DROP COLUMN generation_next_at;