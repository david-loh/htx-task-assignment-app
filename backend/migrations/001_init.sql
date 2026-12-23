-- Up Migration
CREATE TABLE IF NOT EXISTS skills (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_skills_name_lower ON skills (LOWER(name));

CREATE TABLE IF NOT EXISTS developers (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_developers_name_lower ON developers (LOWER(name));

CREATE TABLE IF NOT EXISTS developer_skills (
  developer_id INTEGER NOT NULL REFERENCES developers(id) ON DELETE CASCADE,
  skill_id INTEGER NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
  PRIMARY KEY (developer_id, skill_id)
);

CREATE TABLE IF NOT EXISTS tasks (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'To-do' CHECK (status IN ('To-do', 'In-Progress', 'Done')),
  developer_id INTEGER NULL REFERENCES developers(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tasks_developer_id ON tasks(developer_id);

CREATE TABLE IF NOT EXISTS task_skills (
  task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  skill_id INTEGER NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
  PRIMARY KEY (task_id, skill_id)
);

-- Down Migration
DROP TABLE IF EXISTS task_skills;
DROP TABLE IF EXISTS tasks;
DROP TABLE IF EXISTS developer_skills;
DROP TABLE IF EXISTS developers;
DROP TABLE IF EXISTS skills;
