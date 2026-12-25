import { http, HttpResponse } from 'msw/http';

import { createdTask } from '@/test/fixtures/tasks';

export const tasksUrl = '*/api/tasks';
export const taskConstraintsUrl = '*/api/tasks/constraints';
export const developersUrl = '*/api/developers';
export const skillsUrl = '*/api/skills';

export const taskHandlers = [
  http.get(taskConstraintsUrl, () => HttpResponse.json({ data: { maxDepth: 5, maxTasks: 20 } })),
  http.get(tasksUrl, () => HttpResponse.json({ data: [] })),
  http.get(developersUrl, () => HttpResponse.json({ data: [] })),
  http.get(skillsUrl, () => HttpResponse.json({ data: [] })),
  http.post(tasksUrl, () => HttpResponse.json({ data: createdTask }, { status: 201 })),
];
