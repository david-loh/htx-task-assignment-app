import { http, HttpResponse } from 'msw/http';

import { createdTask } from '@/test/fixtures/tasks';

export const tasksUrl = '*/api/tasks';

export const taskHandlers = [
  http.post(tasksUrl, () => HttpResponse.json({ data: createdTask }, { status: 201 })),
];
