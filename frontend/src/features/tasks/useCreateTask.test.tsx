import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { expect, test } from 'vitest';

import { useCreateTask } from './useCreateTask';
import { createdTask } from '@/test/fixtures/tasks';
import { tasksUrl } from '@/test/mocks/handlers/tasks';
import { server } from '@/test/mocks/server';

function setup() {
  const client = new QueryClient({
    defaultOptions: { mutations: { retry: 1, retryDelay: 0 } },
  });
  client.setQueryData(['tasks'], []);
  const { result } = renderHook(useCreateTask, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  return { client, result };
}

test('invalidates cached tasks after creation', async () => {
  const { client, result } = setup();
  act(() => {
    result.current.mutate({ title: createdTask.title });
  });
  await waitFor(() => {
    expect(result.current.isSuccess).toBe(true);
  });

  expect(result.current.data).toEqual(createdTask);
  expect(client.getQueryState(['tasks'])?.isInvalidated).toBe(true);
});

test('does not retry or invalidate cached tasks after a failed submission', async () => {
  let requests = 0;
  server.use(
    http.post(tasksUrl, () => {
      requests++;
      return HttpResponse.error();
    })
  );
  const { client, result } = setup();
  act(() => {
    result.current.mutate({ title: createdTask.title });
  });
  await waitFor(() => {
    expect(result.current.isError).toBe(true);
  });

  expect(requests).toBe(1);
  expect(client.getQueryState(['tasks'])?.isInvalidated).toBe(false);
});
