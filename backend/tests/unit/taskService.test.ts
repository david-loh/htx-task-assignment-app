import { beforeEach, describe, expect, it, vi } from 'vitest';
import { InvalidInputError, NotFoundError } from '../../src/errors/applicationErrors.js';
import * as developerRepo from '../../src/repositories/developerRepo.js';
import * as skillRepo from '../../src/repositories/skillRepo.js';
import * as taskRepo from '../../src/repositories/taskRepo.js';
import { createTask, updateTask } from '../../src/services/taskService.js';
import type { Task } from '../../src/types/domain.js';

vi.mock('../../src/repositories/developerRepo.js', () => ({ findDeveloperById: vi.fn() }));
vi.mock('../../src/repositories/skillRepo.js', () => ({ findSkillsByNormalizedNames: vi.fn() }));
vi.mock('../../src/repositories/taskRepo.js', () => ({
  findTaskById: vi.fn(),
  insertTask: vi.fn(),
  updateTaskById: vi.fn(),
}));

const backend = { id: 2, name: 'Backend' };
const task: Task = {
  id: 1,
  title: 'Save profile',
  status: 'To-do',
  skills: [backend],
  developerId: null,
  assignee: null,
  createdAt: '2026-01-01T00:00:00.000Z',
};

describe('task assignment', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('uses default values and skips catalog and developer lookups for an unassigned task without skills', async () => {
    const created = { ...task, skills: [] };
    vi.mocked(taskRepo.insertTask).mockResolvedValue(created);

    await expect(createTask({ title: '  Save profile  ' })).resolves.toEqual(created);
    expect(taskRepo.insertTask).toHaveBeenCalledWith({
      title: task.title,
      status: 'To-do',
      developerId: null,
      skillIds: [],
    });
    expect(skillRepo.findSkillsByNormalizedNames).not.toHaveBeenCalled();
    expect(developerRepo.findDeveloperById).not.toHaveBeenCalled();
  });

  it('persists canonical skill IDs when a developer has every required skill', async () => {
    const assigned: Task = { ...task, developerId: 2, assignee: { id: 2, name: 'Bob' } };
    vi.mocked(skillRepo.findSkillsByNormalizedNames).mockResolvedValue([backend]);
    vi.mocked(developerRepo.findDeveloperById).mockResolvedValue({
      id: 2,
      name: 'Bob',
      skills: [backend],
    });
    vi.mocked(taskRepo.insertTask).mockResolvedValue(assigned);

    await expect(
      createTask({ title: task.title, skills: ['Backend', ' backend '], developerId: 2 })
    ).resolves.toEqual(assigned);
    expect(skillRepo.findSkillsByNormalizedNames).toHaveBeenCalledWith(['backend']);
    expect(taskRepo.insertTask).toHaveBeenCalledWith({
      title: task.title,
      status: 'To-do',
      developerId: 2,
      skillIds: [backend.id],
    });
  });

  it('rejects a mix of known and unknown skills before creating a task', async () => {
    vi.mocked(skillRepo.findSkillsByNormalizedNames).mockResolvedValue([backend]);
    const input = { title: task.title, skills: ['Backend', 'Missing', 'missing'] };

    await expect(createTask(input)).rejects.toThrow('Unknown skill(s): missing');
    expect(taskRepo.insertTask).not.toHaveBeenCalled();
  });

  it('requires the assigned developer to exist even when no skills are required', async () => {
    vi.mocked(developerRepo.findDeveloperById).mockResolvedValue(null);

    await expect(createTask({ title: task.title, developerId: 99 })).rejects.toThrow(NotFoundError);
    expect(taskRepo.insertTask).not.toHaveBeenCalled();
  });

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
});
