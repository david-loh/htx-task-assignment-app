import type { Sql, TransactionSql } from 'postgres';
import { sql } from '../config/db.js';
import type { Skill, Task, TaskStatus } from '../types/domain.js';
import { parseSkills } from './repoUtils.js';

interface TaskRow {
  id: number;
  title: string;
  status: TaskStatus;
  developer_id: number | null;
  developer_name: string | null;
  created_at: Date | string;
  skills: Skill[] | string;
}

function mapTaskRow(row: TaskRow): Task {
  return {
    id: row.id,
    title: row.title,
    status: row.status,
    developerId: row.developer_id,
    assignee:
      row.developer_id !== null && row.developer_name !== null
        ? { id: row.developer_id, name: row.developer_name }
        : null,
    skills: parseSkills(row.skills),
    createdAt:
      row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
  };
}

async function selectTasks(db: Sql | TransactionSql, id?: number): Promise<Task[]> {
  const rows = await db<TaskRow[]>`
    SELECT t.id, t.title, t.status, t.developer_id, d.name AS developer_name, t.created_at,
      COALESCE(
        JSON_AGG(JSON_BUILD_OBJECT('id', s.id, 'name', s.name) ORDER BY s.id)
          FILTER (WHERE s.id IS NOT NULL),
        '[]'::json
      ) AS skills
    FROM tasks t
    LEFT JOIN developers d ON d.id = t.developer_id
    LEFT JOIN task_skills ts ON ts.task_id = t.id
    LEFT JOIN skills s ON s.id = ts.skill_id
    ${id === undefined ? db`` : db`WHERE t.id = ${id}`}
    GROUP BY t.id, d.name
    ORDER BY t.created_at, t.id
  `;
  return rows.map(mapTaskRow);
}

/**
 * @returns All tasks with required skills and assignees, ordered by creation time and ID.
 */
export function findAllTasks(): Promise<Task[]> {
  return selectTasks(sql);
}

/**
 * @param id - The task's ID.
 * @returns The matching task with its skills and assignee, or null if absent.
 */
export async function findTaskById(id: number): Promise<Task | null> {
  const [task] = await selectTasks(sql, id);
  return task ?? null;
}

// Read back the write while this transaction still holds the row lock.
async function readWrittenTask(tx: TransactionSql, id: number): Promise<Task> {
  const [task] = await selectTasks(tx, id);
  if (!task) {
    throw new Error(`Written task ${id} could not be retrieved`);
  }
  return task;
}

export interface InsertTaskParams {
  title: string;
  status: TaskStatus;
  developerId: number | null;
  skillIds: number[];
}

/**
 * Persist the task and its required skill associations atomically.
 *
 * @param params - Task fields and resolved skill IDs.
 * @returns The committed task with its associations.
 * @throws {Error} If persistence fails. The transaction is rolled back.
 */
export async function insertTask(params: InsertTaskParams): Promise<Task> {
  return sql.begin(async (tx) => {
    const [task] = await tx<{ id: number }[]>`
      INSERT INTO tasks (title, status, developer_id)
      VALUES (${params.title}, ${params.status}, ${params.developerId})
      RETURNING id
    `;

    if (params.skillIds.length > 0) {
      const rows = params.skillIds.map((skillId) => ({
        task_id: task.id,
        skill_id: skillId,
      }));
      await tx`INSERT INTO task_skills ${tx(rows, 'task_id', 'skill_id')}`;
    }

    return readWrittenTask(tx, task.id);
  });
}

export interface UpdateTaskFields {
  status?: TaskStatus;
  developerId?: number | null;
}

/**
 * Apply supplied fields atomically and read the result while holding the row lock.
 *
 * @param id - The task's ID.
 * @param fields - Assignment or status changes to persist.
 * @returns The task version written by this request, or null if the task is absent.
 */
export async function updateTaskById(id: number, fields: UpdateTaskFields): Promise<Task | null> {
  const changes: { status?: TaskStatus; developer_id?: number | null } = {};
  if (fields.status !== undefined) {
    changes.status = fields.status;
  }
  if (fields.developerId !== undefined) {
    changes.developer_id = fields.developerId;
  }
  if (Object.keys(changes).length === 0) {
    return findTaskById(id);
  }

  return sql.begin(async (tx) => {
    const [updated] = await tx<{ id: number }[]>`
      UPDATE tasks SET ${tx(changes)}
      WHERE id = ${id}
      RETURNING id
    `;
    return updated ? readWrittenTask(tx, updated.id) : null;
  });
}
