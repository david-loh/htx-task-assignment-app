import { randomUUID } from 'node:crypto';
import type { Sql, TransactionSql } from 'postgres';
import { sql } from '../config/db.js';
import { buildTaskTrees, getTaskStatusConflict } from '../domain/taskHierarchy.js';
import { TaskStatusConflictError } from '../errors/applicationErrors.js';
import type { Skill, Task, TaskStatus, TaskTree } from '../types/domain.js';
import { parseSkills } from './repoUtils.js';

interface TaskRow {
  parent_id: number | null;
  id: number;
  title: string;
  status: TaskStatus;
  skill_generation_status: Task['skillGenerationStatus'];
  developer_id: number | null;
  developer_name: string | null;
  created_at: Date | string;
  skills: Skill[] | string;
}

function mapTaskRow(row: TaskRow): Task {
  return {
    id: row.id,
    parentId: row.parent_id,
    title: row.title,
    status: row.status,
    skillGenerationStatus: row.skill_generation_status,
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

/**
 * Load task properties and associations in one query for any read path.
 *
 * @param db - Connection or active write transaction.
 * @param filter - Parameterised WHERE clause, omitted to list all tasks.
 * @returns Flat rows in creation order with ties broken by task ID.
 */
async function selectTasks(db: Sql | TransactionSql, filter = db``): Promise<Task[]> {
  const rows = await db<TaskRow[]>`
    SELECT t.id, t.parent_id, t.title, t.status, t.skill_generation_status,
      t.developer_id, d.name AS developer_name, t.created_at,
      COALESCE(
        JSON_AGG(JSON_BUILD_OBJECT('id', s.id, 'name', s.name) ORDER BY s.id)
          FILTER (WHERE s.id IS NOT NULL),
        '[]'::json
      ) AS skills
    FROM tasks t
    LEFT JOIN developers d ON d.id = t.developer_id
    LEFT JOIN task_skills ts ON ts.task_id = t.id
    LEFT JOIN skills s ON s.id = ts.skill_id
    ${filter}
    GROUP BY t.id, d.name
    ORDER BY t.created_at, t.id
  `;
  return rows.map(mapTaskRow);
}

/**
 * @returns All root tasks with descendants in creation order, then ID order.
 */
export async function findAllTasks(): Promise<TaskTree[]> {
  return buildTaskTrees(await selectTasks(sql));
}

/**
 * @param id - ID of the task at the top of the requested branch.
 * @param db - Use the write transaction when reading back a newly inserted tree.
 * @returns The task with all descendants, or null if it does not exist.
 */
export async function findTaskTreeById(
  id: number,
  db: Sql | TransactionSql = sql
): Promise<TaskTree | null> {
  // Traverse only IDs. The shared query joins skills and assignees once per result set.
  // The creation depth limit must never truncate an existing hierarchy.
  const subtree = db`
    WHERE t.id IN (
      WITH RECURSIVE branch(id) AS (
        SELECT id FROM tasks WHERE id = ${id}
        UNION ALL
        SELECT child.id FROM tasks child JOIN branch ON child.parent_id = branch.id
      )
      SELECT id FROM branch
    )
  `;
  const tasks = await selectTasks(db, subtree);
  const [root] = buildTaskTrees(tasks);
  return root ?? null;
}

/**
 * @param id - The task's ID.
 * @param db - Use the update transaction to read the version just written.
 * @returns The task without descendants, or null if absent.
 */
export async function findTaskById(
  id: number,
  db: Sql | TransactionSql = sql
): Promise<Task | null> {
  const [task] = await selectTasks(db, db`WHERE t.id = ${id}`);
  return task ?? null;
}

export interface InsertTaskParams {
  title: string;
  status: TaskStatus;
  developerId: number | null;
  skillIds: number[];
  subtasks?: InsertTaskParams[];
}

/**
 * Persist the hierarchy and its skill links in one transaction.
 *
 * @param params - Validated task tree with resolved skill IDs.
 * @returns The new hierarchy, read before releasing the transaction.
 * @throws {Error} If a write or readback fails, rolling back the entire tree.
 */
export async function insertTask(params: InsertTaskParams): Promise<TaskTree> {
  return sql.begin(async (tx) => {
    const skillLinks: { task_id: number; skill_id: number }[] = [];
    const group = randomUUID();

    // Each child needs its parent's generated ID. Sequential inserts also preserve
    // sibling order because every row in this transaction shares a timestamp.
    async function insertTaskAndChildren(
      node: InsertTaskParams,
      parentId: number | null
    ): Promise<number> {
      const pending = node.skillIds.length === 0;
      const [task] = await tx<{ id: number }[]>`
        INSERT INTO tasks (title, status, developer_id, parent_id, skill_generation_status, generation_group)
        VALUES (${node.title}, ${node.status}, ${node.developerId}, ${parentId},
          ${pending ? 'pending' : 'not_required'}, ${pending ? group : null})
        RETURNING id
      `;
      for (const skillId of node.skillIds) {
        skillLinks.push({ task_id: task.id, skill_id: skillId });
      }
      for (const child of node.subtasks ?? []) {
        await insertTaskAndChildren(child, task.id);
      }
      return task.id;
    }

    const rootId = await insertTaskAndChildren(params, null);
    if (skillLinks.length > 0) {
      await tx`INSERT INTO task_skills ${tx(skillLinks, 'task_id', 'skill_id')}`;
    }

    const root = await findTaskTreeById(rootId, tx);
    if (!root) {
      throw new Error(`Written hierarchy ${rootId} could not be retrieved`);
    }
    return root;
  });
}

export interface UpdateTaskFields {
  status?: TaskStatus;
  developerId?: number | null;
}

/**
 * Serialize status changes on adjacent tasks until the update commits.
 *
 * @param tx - Transaction that will write the new status.
 * @param id - Task being updated.
 * @param status - Requested status.
 * @returns False if the target no longer exists, true if the update may proceed.
 * @throws {TaskStatusConflictError} If the transition breaks the completion rule.
 */
async function lockAndValidateStatus(
  tx: TransactionSql,
  id: number,
  status: TaskStatus
): Promise<boolean> {
  // Completing a parent and reopening a child must contend for the same row.
  // Take locks from parent to child so neither request waits in the opposite order.
  const [parent] = await tx<{ status: TaskStatus }[]>`
    SELECT p.status FROM tasks p JOIN tasks t ON t.parent_id = p.id
    WHERE t.id = ${id} FOR UPDATE OF p
  `;
  const [target] = await tx`SELECT id FROM tasks WHERE id = ${id} FOR UPDATE`;
  if (!target) {
    return false;
  }

  // A separate READ COMMITTED statement sees children changed while we waited.
  let hasIncompleteChildren = false;
  if (status === 'Done') {
    const [child] = await tx`
      SELECT id FROM tasks WHERE parent_id = ${id} AND status <> 'Done' LIMIT 1
    `;
    hasIncompleteChildren = Boolean(child);
  }
  const conflict = getTaskStatusConflict({
    requestedStatus: status,
    parentStatus: parent?.status,
    hasIncompleteChildren,
  });
  if (conflict) {
    throw new TaskStatusConflictError(conflict);
  }
  return true;
}

/**
 * Apply supplied fields atomically and read the result while holding the row lock.
 *
 * @param id - The task's ID.
 * @param fields - Assignment or status changes to persist.
 * @returns The task version written by this request, or null if the task is absent.
 * @throws {TaskStatusConflictError} If the new status conflicts with a parent or child.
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
    if (fields.status !== undefined) {
      const taskExists = await lockAndValidateStatus(tx, id, fields.status);
      if (!taskExists) {
        return null;
      }
    }
    const [updated] = await tx<{ id: number }[]>`
      UPDATE tasks SET ${tx(changes)}
      WHERE id = ${id}
      RETURNING id
    `;
    if (!updated) {
      return null;
    }

    // Read back the result before releasing the row lock to another writer.
    const task = await findTaskById(updated.id, tx);
    if (!task) {
      throw new Error(`Written task ${updated.id} could not be retrieved`);
    }
    return task;
  });
}
