import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { afterEach, expect, test } from 'vitest';

import App from '@/App';
import { createdTask } from '@/test/fixtures/tasks';
import { developersUrl, skillsUrl, tasksUrl } from '@/test/mocks/handlers/tasks';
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

test('navigates to the task list after successfully creating a task', async () => {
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
  await waitFor(() => {
    expect(window.location.pathname).toBe('/tasks');
  });
  expect(screen.queryByText('Task created successfully')).not.toBeInTheDocument();
  expect(requests).toEqual([{ title: 'Design' }]);
});

test('submits optional selections and clears a developer who no longer matches', async () => {
  const frontend = { id: 1, name: 'Frontend' };
  const backend = { id: 2, name: 'Backend' };
  const requests: unknown[] = [];
  server.use(
    http.get(skillsUrl, () => HttpResponse.json({ data: [frontend, backend] })),
    http.get(developersUrl, () =>
      HttpResponse.json({
        data: [
          { id: 1, name: 'Alice', skills: [frontend] },
          { id: 2, name: 'Carol', skills: [frontend, backend] },
        ],
      })
    ),
    http.post(tasksUrl, async ({ request }) => {
      requests.push(await request.json());
      return HttpResponse.json({ data: createdTask }, { status: 201 });
    })
  );
  const { user, title, submit } = openPage();
  async function options(label: string) {
    const control = screen.getByRole('combobox', { name: label });
    await waitFor(() => {
      expect(control).toBeEnabled();
    });
    await user.click(control);
    const listbox = screen
      .getAllByRole('listbox')
      .find(({ id }) => id === control.getAttribute('aria-controls'));
    if (!listbox) throw new Error(`Expected an open listbox for ${label}`);
    return within(listbox);
  }
  await user.type(title, 'Design');
  await user.click((await options('Developer')).getByRole('option', { name: 'Alice' }));
  const availableSkills = await options('Skills');
  await user.click(availableSkills.getByRole('option', { name: 'Frontend' }));
  await user.click(availableSkills.getByRole('option', { name: 'Backend' }));
  await user.keyboard('{Escape}');
  const eligible = await options('Developer');
  expect(eligible.queryByRole('option', { name: 'Alice' })).toBeNull();
  expect(eligible.getByRole('option', { name: 'Carol' })).toBeInTheDocument();
  expect(screen.getByText('Unassigned')).toBeInTheDocument();
  await user.click(eligible.getByRole('option', { name: 'Carol' }));
  await user.click((await options('Status')).getByRole('option', { name: 'In-Progress' }));
  await user.click(submit);
  await waitFor(() => {
    expect(window.location.pathname).toBe('/tasks');
  });
  expect(requests).toEqual([
    { title: 'Design', skills: ['Frontend', 'Backend'], developerId: 2, status: 'In-Progress' },
  ]);
});

test('allows title-only creation when the optional catalogs fail to load', async () => {
  const requests: unknown[] = [];
  server.use(
    http.get(skillsUrl, () =>
      HttpResponse.json({ error: { message: 'Unable to load skills' } }, { status: 500 })
    ),
    http.get(developersUrl, () =>
      HttpResponse.json({ error: { message: 'Unable to load developers' } }, { status: 500 })
    ),
    http.post(tasksUrl, async ({ request }) => {
      requests.push(await request.json());
      return HttpResponse.json({ data: createdTask }, { status: 201 });
    })
  );
  const { user, title, submit } = openPage();
  expect(await screen.findByText('Unable to load skills')).toBeInTheDocument();
  expect(await screen.findByText('Unable to load developers')).toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'Skills' })).toBeDisabled();
  expect(screen.getByRole('combobox', { name: 'Developer' })).toBeDisabled();
  expect(screen.getByRole('combobox', { name: 'Status' })).toBeEnabled();
  await user.type(title, 'Design');
  await user.click(submit);
  await waitFor(() => {
    expect(window.location.pathname).toBe('/tasks');
  });
  expect(requests).toEqual([{ title: 'Design' }]);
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
    expect(window.location.pathname).toBe('/tasks');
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
  await waitFor(() => {
    expect(window.location.pathname).toBe('/tasks');
  });
});
