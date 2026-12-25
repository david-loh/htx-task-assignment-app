import { http, HttpResponse } from 'msw/http';
import { expect, test } from 'vitest';

import { createTask, getTaskConstraints } from './tasks';
import { createdTask } from '@/test/fixtures/tasks';
import { taskConstraintsUrl, tasksUrl } from '@/test/mocks/handlers/tasks';
import { server } from '@/test/mocks/server';

test('posts only the title and returns the created task from the response envelope', async () => {
  let body: unknown;
  server.use(
    http.post(tasksUrl, async ({ request }) => {
      body = await request.json();
      return HttpResponse.json({ data: createdTask }, { status: 201 });
    })
  );

  const input = { title: createdTask.title };
  await expect(createTask(input)).resolves.toEqual(createdTask);
  expect(body).toEqual(input);
});

test('uses the default task handler when no test override is registered', async () => {
  await expect(createTask({ title: createdTask.title })).resolves.toEqual(createdTask);
});

test('preserves validation errors from the API client', async () => {
  const error = {
    message: 'Validation failed',
    details: [{ path: 'title', message: 'Task title is required' }],
  };
  server.use(http.post(tasksUrl, () => HttpResponse.json({ error }, { status: 400 })));

  await expect(createTask({ title: '' })).rejects.toMatchObject({ error });
});

test('loads effective task hierarchy constraints from the backend', async () => {
  await expect(getTaskConstraints(new AbortController().signal)).resolves.toEqual({
    maxDepth: 5,
    maxTasks: 20,
  });
  server.use(
    http.get(taskConstraintsUrl, () => HttpResponse.json({ data: { maxDepth: 4, maxTasks: 12 } }))
  );
  await expect(getTaskConstraints(new AbortController().signal)).resolves.toEqual({
    maxDepth: 4,
    maxTasks: 12,
  });
});
