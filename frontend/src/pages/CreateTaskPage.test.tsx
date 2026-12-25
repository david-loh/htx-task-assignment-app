import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { afterEach, expect, test } from 'vitest';

import App from '@/App';
import { createdTask } from '@/test/fixtures/tasks';
import {
  developersUrl,
  skillsUrl,
  taskConstraintsUrl,
  tasksUrl,
} from '@/test/mocks/handlers/tasks';
import { server } from '@/test/mocks/server';

function at<T>(items: readonly T[], index: number): T {
  const item = items[index];
  if (item === undefined) throw new Error(`Expected item at index ${String(index)}`);
  return item;
}

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

async function openPage() {
  const user = userEvent.setup();
  window.history.replaceState(null, '', '/tasks/new');
  render(<App />);
  const title = await screen.findByRole('textbox', { name: 'Task title' });
  const submit = screen.getByRole('button', { name: 'Create' });
  return { user, title, submit };
}

test('navigates after submitting one root task and shows success feedback', async () => {
  const requests: unknown[] = [];
  server.use(
    http.post(tasksUrl, async ({ request }) => {
      requests.push(await request.json());
      return HttpResponse.json({ data: createdTask }, { status: 201 });
    })
  );
  const { user, title, submit } = await openPage();

  await user.type(title, '  Design  ');
  await user.click(submit);
  await waitFor(() => {
    expect(window.location.pathname).toBe('/tasks');
  });
  expect(await screen.findByText('Task hierarchy created successfully')).toBeInTheDocument();
  expect(requests).toEqual([{ title: 'Design' }]);
});

test('creates siblings and nested subtasks in one request', async () => {
  const requests: unknown[] = [];
  server.use(
    http.post(tasksUrl, async ({ request }) => {
      requests.push(await request.json());
      return HttpResponse.json({ data: createdTask }, { status: 201 });
    })
  );
  const { user, title, submit } = await openPage();
  await user.type(title, 'Root');
  await user.click(screen.getByRole('button', { name: 'Add subtask' }));
  await user.click(at(screen.getAllByRole('button', { name: 'Add subtask' }), 0));
  await user.click(at(screen.getAllByRole('button', { name: 'Add subtask' }), 1));
  const titles = screen.getAllByRole('textbox', { name: 'Task title' });
  await user.type(at(titles, 1), 'First child');
  await user.type(at(titles, 2), 'Nested leaf');
  await user.type(at(titles, 3), 'Second child');
  await user.click(submit);
  await waitFor(() => {
    expect(window.location.pathname).toBe('/tasks');
  });
  expect(requests).toEqual([
    {
      title: 'Root',
      subtasks: [
        { title: 'First child', subtasks: [{ title: 'Nested leaf' }] },
        { title: 'Second child' },
      ],
    },
  ]);
});

test('preserves the current task fields and clears an ineligible developer when skills change', async () => {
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
  const { user, title, submit } = await openPage();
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
  expect((await options('Developer')).queryByRole('option', { name: 'Alice' })).toBeNull();
  await user.keyboard('{Escape}');
  await user.click(submit);
  await waitFor(() => {
    expect(window.location.pathname).toBe('/tasks');
  });
  expect(requests).toEqual([{ title: 'Design', skills: ['Frontend', 'Backend'] }]);
});

test('disables adding tasks at configured limits but permits draft removal and restores capacity', async () => {
  server.use(
    http.get(taskConstraintsUrl, () => HttpResponse.json({ data: { maxDepth: 2, maxTasks: 2 } }))
  );
  const { user } = await openPage();
  await user.click(screen.getByRole('button', { name: 'Add subtask' }));
  expect(screen.getByText('Tasks 2 / 2')).toBeInTheDocument();
  expect(
    screen
      .getAllByRole('button', { name: 'Add subtask' })
      .every((button) => button.hasAttribute('disabled'))
  ).toBe(true);
  const subtaskTitle = at(screen.getAllByRole('textbox', { name: 'Task title' }), 1);
  await user.type(subtaskTitle, 'Keep this');
  await user.click(screen.getByRole('button', { name: 'Remove' }));
  await user.click(at(screen.getAllByRole('button', { name: 'Remove' }), 1));
  expect(screen.getByText('Tasks 1 / 2')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Add subtask' })).toBeEnabled();
});

test('renders a wide hierarchy up to the backend task-count limit', async () => {
  await openPage();
  for (let index = 1; index < 20; index++) {
    fireEvent.click(at(screen.getAllByRole('button', { name: 'Add subtask' }), 0));
  }
  expect(screen.getByText('Tasks 20 / 20')).toBeInTheDocument();
  expect(
    screen
      .getAllByRole('button', { name: 'Add subtask' })
      .every((button) => button.hasAttribute('disabled'))
  ).toBe(true);
}, 60_000);

test('collapsed task branches remain part of validation and errors expand the tree', async () => {
  const { user, title, submit } = await openPage();
  await user.type(title, 'Root');
  await user.click(screen.getByRole('button', { name: 'Add subtask' }));
  await user.click(at(screen.getAllByRole('button', { name: 'Collapse' }), 0));
  expect(screen.getAllByRole('button', { name: 'Expand' })).toHaveLength(1);
  expect(screen.queryAllByRole('textbox', { name: 'Task title' })).toHaveLength(0);
  await user.click(submit);
  expect(await screen.findByText('Task title is required')).toBeInTheDocument();
  expect(screen.getAllByRole('button', { name: 'Collapse' })).toHaveLength(2);
  expect(screen.getAllByRole('textbox', { name: 'Task title' })).toHaveLength(2);
});

test('marks a parent Done status invalid when a new incomplete descendant is added', async () => {
  const { user, title, submit } = await openPage();
  await user.type(title, 'Parent');
  const status = screen.getByRole('combobox', { name: 'Status' });
  await user.click(status);
  await user.click(
    within(await screen.findByRole('listbox')).getByRole('option', { name: 'Done' })
  );
  await user.click(screen.getByRole('button', { name: 'Add subtask' }));
  expect(screen.getByText('Incomplete subtasks')).toBeInTheDocument();
  await user.click(submit);
  expect(await screen.findByText('Complete all subtasks before Done')).toBeInTheDocument();
  expect(window.location.pathname).toBe('/tasks/new');
});

test('allows a parent to be marked Done after its child is Done without auto-changing it', async () => {
  const requests: unknown[] = [];
  server.use(
    http.post(tasksUrl, async ({ request }) => {
      requests.push(await request.json());
      return HttpResponse.json({ data: createdTask }, { status: 201 });
    })
  );
  const { user, title, submit } = await openPage();
  await user.type(title, 'Parent');
  await user.click(screen.getByRole('button', { name: 'Add subtask' }));
  await user.type(at(screen.getAllByRole('textbox', { name: 'Task title' }), 1), 'Child');
  const statuses = screen.getAllByRole('combobox', { name: 'Status' });
  async function chooseStatus(index: number) {
    const control = at(statuses, index);
    await user.click(control);
    const listbox = screen
      .getAllByRole('listbox')
      .find(({ id }) => id === control.getAttribute('aria-controls'));
    if (!listbox) throw new Error(`Expected a status list for draft ${String(index)}`);
    await user.click(within(listbox).getByRole('option', { name: 'Done' }));
    await user.keyboard('{Escape}');
  }
  await chooseStatus(1);
  expect(at(statuses, 0)).toHaveAttribute('aria-expanded', 'false');
  await chooseStatus(0);
  await user.click(submit);
  await waitFor(() => {
    expect(window.location.pathname).toBe('/tasks');
  });
  expect(requests).toEqual([
    { title: 'Parent', status: 'Done', subtasks: [{ title: 'Child', status: 'Done' }] },
  ]);
});

test('prevents adding below a max-depth branch but leaves other branches eligible', async () => {
  server.use(
    http.get(taskConstraintsUrl, () => HttpResponse.json({ data: { maxDepth: 2, maxTasks: 20 } }))
  );
  const { user } = await openPage();
  await user.click(screen.getByRole('button', { name: 'Add subtask' }));
  const addButtons = screen.getAllByRole('button', { name: 'Add subtask' });
  expect(at(addButtons, 1)).toBeDisabled();
  expect(at(addButtons, 0)).toBeEnabled();
  await user.hover(at(addButtons, 1));
  expect(await screen.findByRole('tooltip', { name: 'Maximum depth: 2.' })).toBeInTheDocument();
});

test('maps a nested backend validation path to the matching draft field and preserves values', async () => {
  server.use(
    http.post(tasksUrl, () =>
      HttpResponse.json(
        {
          error: {
            message: 'Validation failed',
            details: [{ path: 'subtasks.0.title', message: 'Task title is required' }],
          },
        },
        { status: 400 }
      )
    )
  );
  const { user, title, submit } = await openPage();
  await user.type(title, 'Root');
  await user.click(screen.getByRole('button', { name: 'Add subtask' }));
  await user.click(submit);
  expect(await screen.findByText('Task title is required')).toBeInTheDocument();
  expect(title).toHaveValue('Root');
  expect(window.location.pathname).toBe('/tasks/new');
});

test('blocks creation when backend constraints are unavailable and offers retry', async () => {
  server.use(
    http.get(
      taskConstraintsUrl,
      () => HttpResponse.json({ error: { message: 'Offline' } }, { status: 500 }),
      { once: true }
    )
  );
  const user = userEvent.setup();
  window.history.replaceState(null, '', '/tasks/new');
  render(<App />);
  expect(
    await screen.findByText('Task creation limits could not be loaded: Offline')
  ).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Create' })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Retry limits' }));
  expect(await screen.findByRole('button', { name: 'Create' })).toBeInTheDocument();
});

test('prevents duplicate submissions while the hierarchy request is pending', async () => {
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
  const { user, title, submit } = await openPage();
  await user.type(title, 'Design');
  try {
    await user.dblClick(submit);
    await waitFor(() => {
      expect(requests).toBe(1);
    });
    expect(submit).toBeDisabled();
    expect(title).toHaveAttribute('readonly');
  } finally {
    finish();
  }
  await waitFor(() => {
    expect(window.location.pathname).toBe('/tasks');
  });
});
