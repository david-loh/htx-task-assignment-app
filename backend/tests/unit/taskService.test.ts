import { beforeEach, describe, expect, it, vi } from 'vitest';
import { InvalidInputError, NotFoundError } from '../../src/errors/applicationErrors.js';
import * as developerRepo from '../../src/repositories/developerRepo.js';
import * as skillRepo from '../../src/repositories/skillRepo.js';
import * as taskRepo from '../../src/repositories/taskRepo.js';
import { createTask, updateTask } from '../../src/services/taskService.js';
import type { Task } from '../../src/types/domain.js';

vi.mock('../../src/repositories/developerRepo.js', () => ({
  findDeveloperById: vi.fn(),
  findDevelopersByIds: vi.fn(),
}));
vi.mock('../../src/repositories/skillRepo.js', () => ({ findSkillsByNames: vi.fn() }));
vi.mock('../../src/repositories/taskRepo.js', () => ({
  findTaskById: vi.fn(),
  insertTask: vi.fn(),
  updateTaskById: vi.fn(),
}));

const backend = { id: 2, name: 'Backend' };
const task: Task = {
  id: 1,
  parentId: null,
  title: 'Save profile',
  status: 'To-do',
  skills: [backend],
  skillGenerationStatus: 'not_required',
  developerId: null,
  assignee: null,
  createdAt: '2026-01-01T00:00:00.000Z',
};

describe('task assignment', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('uses default values and skips skill and developer lookups for an unassigned task without skills', async () => {
    const created = { ...task, skills: [], subtasks: [] };
    vi.mocked(taskRepo.insertTask).mockResolvedValue(created);

    await expect(createTask({ title: '  Save profile  ' })).resolves.toEqual(created);
    expect(taskRepo.insertTask).toHaveBeenCalledWith({
      title: task.title,
      status: 'To-do',
      developerId: null,
      subtasks: [],
      skillIds: [],
    });
    expect(developerRepo.findDevelopersByIds).not.toHaveBeenCalled();
    expect(skillRepo.findSkillsByNames).not.toHaveBeenCalled();
    expect(developerRepo.findDeveloperById).not.toHaveBeenCalled();
  });

  it('persists canonical skill IDs when a developer has every required skill', async () => {
    const assigned = { ...task, subtasks: [], developerId: 2, assignee: { id: 2, name: 'Bob' } };
    vi.mocked(skillRepo.findSkillsByNames).mockResolvedValue(
      new Map([
        ['Backend', backend],
        [' backend ', backend],
        ['BACKEND', backend],
      ])
    );
    vi.mocked(developerRepo.findDevelopersByIds).mockResolvedValue([
      {
        id: 2,
        name: 'Bob',
        skills: [backend],
      },
    ]);
    vi.mocked(taskRepo.insertTask).mockResolvedValue(assigned);

    await expect(
      createTask({ title: task.title, skills: ['Backend', ' backend '], developerId: 2 })
    ).resolves.toEqual(assigned);
    expect(skillRepo.findSkillsByNames).toHaveBeenCalledWith(['Backend', ' backend ']);
    expect(taskRepo.insertTask).toHaveBeenCalledWith({
      title: task.title,
      status: 'To-do',
      developerId: 2,
      subtasks: [],
      skillIds: [backend.id],
    });
  });

  it('rejects a mix of known and unknown skills before creating a task', async () => {
    vi.mocked(skillRepo.findSkillsByNames).mockResolvedValue(
      new Map([
        ['Backend', backend],
        [' backend ', backend],
        ['BACKEND', backend],
      ])
    );
    const input = { title: task.title, skills: ['Backend', 'Missing Skill', 'missingskill'] };

    await expect(createTask(input)).rejects.toThrow('Unknown skill(s): Missing Skill');
    expect(taskRepo.insertTask).not.toHaveBeenCalled();
  });

  it('rejects assignment without specified skills even for an existing developer', async () => {
    vi.mocked(developerRepo.findDevelopersByIds).mockResolvedValue([
      { id: 2, name: 'Bob', skills: [backend] },
    ]);

    await expect(createTask({ title: task.title, developerId: 2 })).rejects.toThrow(
      InvalidInputError
    );
    expect(taskRepo.insertTask).not.toHaveBeenCalled();
  });

  it.each(['pending', 'processing', 'failed'] as const)(
    'blocks assignment while generation is %s',
    async (skillGenerationStatus) => {
      vi.mocked(taskRepo.findTaskById).mockResolvedValue({
        ...task,
        skills: [],
        skillGenerationStatus,
      });
      await expect(updateTask(task.id, { developerId: 2 })).rejects.toThrow(InvalidInputError);
      expect(developerRepo.findDeveloperById).not.toHaveBeenCalled();
      expect(taskRepo.updateTaskById).not.toHaveBeenCalled();
    }
  );

  it('checks persisted requirements before changing the assignee or status', async () => {
    vi.mocked(taskRepo.findTaskById).mockResolvedValue(task);
    vi.mocked(developerRepo.findDeveloperById).mockResolvedValue({
      id: 3,
      name: 'New developer',
      skills: [],
    });

    await expect(updateTask(task.id, { developerId: 3, status: 'Done' })).rejects.toThrow(
      InvalidInputError
    );
    expect(taskRepo.updateTaskById).not.toHaveBeenCalled();
  });

  it('reports a missing task before checking an assignee', async () => {
    vi.mocked(taskRepo.findTaskById).mockResolvedValue(null);
    await expect(updateTask(99, { developerId: 2 })).rejects.toThrow(NotFoundError);
    expect(developerRepo.findDeveloperById).not.toHaveBeenCalled();
    expect(taskRepo.updateTaskById).not.toHaveBeenCalled();
  });

  it('reports a task that is missing when an update executes', async () => {
    vi.mocked(taskRepo.updateTaskById).mockResolvedValue(null);
    await expect(updateTask(99, { status: 'Done' })).rejects.toThrow(NotFoundError);
  });

  it('loads repeated developers and skills once for the entire tree', async () => {
    vi.mocked(skillRepo.findSkillsByNames).mockResolvedValue(
      new Map([
        ['Backend', backend],
        [' backend ', backend],
        ['BACKEND', backend],
      ])
    );
    vi.mocked(developerRepo.findDevelopersByIds).mockResolvedValue([
      { id: 2, name: 'Bob', skills: [backend] },
    ]);
    const child = { title: 'Child', skills: ['BACKEND', 'Backend'], developerId: 2 };
    await createTask({ ...child, subtasks: [child, { ...child, subtasks: [child] }] });
    expect(skillRepo.findSkillsByNames).toHaveBeenCalledExactlyOnceWith(['BACKEND', 'Backend']);
    expect(developerRepo.findDevelopersByIds).toHaveBeenCalledExactlyOnceWith([2]);
  });

  it('checks a nested assignee against the skills of that task even when a sibling needs different skills', async () => {
    const frontend = { id: 1, name: 'Frontend' };
    vi.mocked(skillRepo.findSkillsByNames).mockResolvedValue(
      new Map([
        ['Frontend', frontend],
        ['Backend', backend],
      ])
    );
    vi.mocked(developerRepo.findDevelopersByIds).mockResolvedValue([
      { id: 2, name: 'Bob', skills: [backend] },
    ]);

    await expect(
      createTask({
        title: 'Dashboard',
        subtasks: [
          { title: 'API', skills: ['Backend'], developerId: 2 },
          { title: 'Page', skills: ['Frontend'], developerId: 2 },
        ],
      })
    ).rejects.toThrow('subtasks.1: Developer Bob lacks required skill(s): Frontend');
    expect(taskRepo.insertTask).not.toHaveBeenCalled();
  });
});
