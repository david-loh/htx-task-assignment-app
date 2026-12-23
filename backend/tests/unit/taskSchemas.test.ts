import { describe, expect, it } from 'vitest';
import { idParamsSchema, idSchema } from '../../src/schemas/idSchemas.js';
import { createTaskBodySchema, updateTaskBodySchema } from '../../src/schemas/taskSchemas.js';

describe('resource ID validation', () => {
  it.each(['1', '2147483647'])('accepts positive PostgreSQL integer ID %s', (id) => {
    expect(idParamsSchema.parse({ id })).toEqual({ id: Number(id) });
  });

  it.each(['0', '-1', '1.5', '1e2', '0x10', '2147483648', '', ' 1', 'abc'])(
    'rejects invalid path ID %j',
    (id) => {
      expect(idParamsSchema.safeParse({ id }).success).toBe(false);
    }
  );

  it.each([0, -1, 1.5, 2147483648, '1', true, NaN, Infinity])(
    'rejects invalid numeric ID %j',
    (id) => {
      expect(idSchema.safeParse(id).success).toBe(false);
    }
  );
});

describe('task creation validation', () => {
  it('accepts an omitted assignment, status and skill list', () => {
    expect(createTaskBodySchema.parse({ title: '  New task  ' })).toEqual({ title: 'New task' });
  });

  it('accepts boundary lengths and explicitly empty skills', () => {
    expect(createTaskBodySchema.safeParse({ title: 'a'.repeat(500), skills: [] }).success).toBe(
      true
    );
    expect(
      createTaskBodySchema.safeParse({ title: 'Task', skills: ['a'.repeat(100)] }).success
    ).toBe(true);
  });

  it.each([
    null,
    [],
    {},
    { title: 123 },
    { title: '' },
    { title: '  ' },
    { title: 'a'.repeat(501) },
    { title: 'a\0b' },
    { title: 'Task', skills: null },
    { title: 'Task', skills: 'Frontend' },
    { title: 'Task', skills: [1] },
    { title: 'Task', skills: [' '] },
    { title: 'Task', skills: ['a'.repeat(101)] },
    { title: 'Task', skills: ['Front\0end'] },
    { title: 'Task', developerId: '1' },
    { title: 'Task', developerId: 0 },
    { title: 'Task', status: 'done' },
    { title: 'Task', status: null },
    { title: 'Task', subtasks: [] },
  ])('rejects invalid create payload %j', (input) => {
    expect(createTaskBodySchema.safeParse(input).success).toBe(false);
  });
});

describe('task update validation', () => {
  it.each([
    { developerId: null },
    { developerId: 1 },
    { status: 'To-do' },
    { status: 'In-Progress' },
    { status: 'Done', developerId: null },
  ])('accepts update %j', (input) => {
    expect(updateTaskBodySchema.parse(input)).toEqual(input);
  });

  it.each([
    {},
    null,
    [],
    { status: null },
    { status: 'Blocked' },
    { developerId: false },
    { developerId: -1 },
    { developerId: 1.1 },
    { developerId: 2147483648 },
    { title: 'Change title' },
    { status: 'Done', skills: [] },
    { developerId: null, id: 1 },
  ])('rejects invalid or unsupported update %j', (input) => {
    expect(updateTaskBodySchema.safeParse(input).success).toBe(false);
  });
});
