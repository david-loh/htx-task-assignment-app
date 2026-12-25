import { describe, expect, it } from 'vitest';
import { maxTaskDepthSchema } from '../../src/config/taskLimits.js';
import { buildTaskTrees, getTaskStatusConflict } from '../../src/domain/taskHierarchy.js';
import type { Task } from '../../src/types/domain.js';

describe('depth configuration', () => {
  it('defaults to 5 and accepts both boundaries', () => {
    expect(maxTaskDepthSchema.parse(undefined)).toBe(5);
    expect(maxTaskDepthSchema.parse('3')).toBe(3);
    expect(maxTaskDepthSchema.parse('10')).toBe(10);
  });
  it.each(['', '2', '11', '3.5', '5abc', 'NaN', '1e1'])('rejects %j', (input) => {
    expect(maxTaskDepthSchema.safeParse(input).success).toBe(false);
  });
});

describe('hierarchy rules', () => {
  it.each(['To-do', 'In-Progress', 'Done'] as const)(
    'allows %s when the parent is open and children are complete',
    (requestedStatus) => {
      const conflict = getTaskStatusConflict({
        requestedStatus,
        parentStatus: 'To-do',
        hasIncompleteChildren: false,
      });
      expect(conflict).toBeNull();
    }
  );

  it.each([
    ['To-do', 'PARENT_TASK_DONE'],
    ['In-Progress', 'PARENT_TASK_DONE'],
    ['Done', null],
  ] as const)('checks %s under a completed parent', (requestedStatus, expected) => {
    const conflict = getTaskStatusConflict({
      requestedStatus,
      parentStatus: 'Done',
      hasIncompleteChildren: false,
    });
    expect(conflict).toBe(expected);
  });

  it.each([
    ['To-do', null],
    ['In-Progress', null],
    ['Done', 'INCOMPLETE_SUBTASKS'],
  ] as const)('checks %s with incomplete children', (requestedStatus, expected) => {
    const conflict = getTaskStatusConflict({ requestedStatus, hasIncompleteChildren: true });
    expect(conflict).toBe(expected);
  });

  it('assembles out-of-order rows, preserving sibling order and the subtree root parent ID', () => {
    const task = (id: number, parentId: number | null): Task => ({
      id,
      parentId,
      title: 'Same',
      status: 'To-do',
      skills: [],
      developerId: null,
      assignee: null,
      createdAt: '2026-01-01T00:00:00Z',
      skillGenerationStatus: 'not_required',
    });
    const rows = [task(4, 2), task(3, 2), task(2, 1), task(5, null)];
    expect(buildTaskTrees(rows)).toEqual([
      {
        ...rows[2],
        subtasks: [
          { ...rows[0], subtasks: [] },
          { ...rows[1], subtasks: [] },
        ],
      },
      { ...rows[3], subtasks: [] },
    ]);
  });
});
