import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { afterEach, expect, test } from 'vitest';

import App from '@/App';
import { createdTask } from '@/test/fixtures/tasks';
import { tasksUrl } from '@/test/mocks/handlers/tasks';
import { server } from '@/test/mocks/server';

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

function openPage() {
  const user = userEvent.setup();
  window.history.replaceState(null, '', '/tasks/new');
  render(<App />);
  const title = screen.getByRole('textbox', { name: 'Task title' });
  const submit = screen.getByRole('button', { name: 'Create' });
  return { user, title, submit };
}

test('creates consecutive tasks and clears the title after each successful save', async () => {
  const requests: unknown[] = [];
  server.use(
    http.post(tasksUrl, async ({ request }) => {
      requests.push(await request.json());
      return HttpResponse.json({ data: createdTask }, { status: 201 });
    })
  );
  const { user, title, submit } = openPage();

  await user.type(title, '  Design  ');
  await user.click(submit);
  expect(await screen.findByText('Task created successfully')).toBeInTheDocument();
  expect(title).toHaveValue('');
  expect(title).toHaveFocus();

  await user.type(title, 'Implement');
  await user.click(submit);
  await waitFor(() => {
    expect(title).toHaveValue('');
  });
  expect(requests).toEqual([{ title: 'Design' }, { title: 'Implement' }]);
  expect(window.location.pathname).toBe('/tasks/new');
});

test('protects the draft and prevents duplicate requests while saving', async () => {
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  let requests = 0;
  server.use(
    http.post(tasksUrl, async () => {
      requests++;
      await pending;
      return HttpResponse.json({ data: createdTask }, { status: 201 });
    })
  );
  const { user, title, submit } = openPage();
  await user.type(title, 'Design');
  try {
    await user.dblClick(submit);
    await waitFor(() => {
      expect(requests).toBe(1);
    });
    expect(submit).toBeDisabled();
    expect(title).toHaveAttribute('readonly');
    expect(title).toHaveValue('Design');
  } finally {
    finish();
  }
  await waitFor(() => {
    expect(submit).toBeEnabled();
  });
  expect(requests).toBe(1);
});

test('shows the server error and preserves the title for a manual retry', async () => {
  server.use(
    http.post(
      tasksUrl,
      () => HttpResponse.json({ error: { message: 'Unable to save task' } }, { status: 500 }),
      { once: true }
    )
  );
  const { user, title, submit } = openPage();
  await user.type(title, 'Design');
  await user.click(submit);

  expect(await screen.findByText('Unable to save task')).toBeInTheDocument();
  expect(title).toHaveValue('Design');
  expect(title).not.toHaveAttribute('readonly');
  await user.click(submit);
  expect(await screen.findByText('Task created successfully')).toBeInTheDocument();
  expect(title).toHaveValue('');
});
