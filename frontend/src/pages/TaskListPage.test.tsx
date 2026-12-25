import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConfigProvider } from 'antd';
import { http, HttpResponse } from 'msw/http';
import { afterEach, expect, test } from 'vitest';

import App from '@/App';
import { createdTask } from '@/test/fixtures/tasks';
import { developersUrl, skillsUrl, tasksUrl } from '@/test/mocks/handlers/tasks';
import { server } from '@/test/mocks/server';

const frontend = { id: 1, name: 'Frontend' };
const backend = { id: 2, name: 'Backend' };
const alice = { id: 1, name: 'Alice', skills: [frontend] };
const carol = { id: 2, name: 'Carol', skills: [frontend, backend] };
const fullStackTask = {
  ...createdTask,
  id: 2,
  title: 'Build a profile editor',
  skills: [frontend, backend],
  developerId: carol.id,
  assignee: { id: carol.id, name: carol.name },
};

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

function openPage(withTasks = true) {
  if (withTasks) {
    server.use(
      http.get(tasksUrl, () => HttpResponse.json({ data: [createdTask, fullStackTask] })),
      http.get(developersUrl, () => HttpResponse.json({ data: [alice, carol] }))
    );
  }
  window.history.replaceState(null, '', '/tasks');
  render(
    <ConfigProvider theme={{ token: { motion: false } }}>
      <App />
    </ConfigProvider>
  );
  return userEvent.setup();
}

function status(title = createdTask.title) {
  return screen.getByRole('combobox', { name: `Status for ${title}` });
}

function assignee(title = createdTask.title) {
  return screen.getByRole('combobox', { name: `Assignee for ${title}` });
}

function selectCell(control: HTMLElement) {
  const cell = control.closest('td');
  if (!cell) throw new Error('Expected a select inside a table cell');
  return within(cell);
}

async function choose(
  user: ReturnType<typeof userEvent.setup>,
  select: HTMLElement,
  label: string
) {
  await user.click(select);
  const listbox = await screen.findByRole('listbox');
  await user.click(within(listbox).getByRole('option', { name: label }));
}

function serverError(message: string) {
  return HttpResponse.json({ error: { message } }, { status: 500 });
}

test('lists task details and offers only developers with every required skill', async () => {
  const user = openPage();
  const table = await screen.findByRole('table', { name: 'Tasks' });
  expect(
    within(table)
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent)
  ).toEqual(['Task Title', 'Skills', 'Status', 'Assignee']);
  expect(within(table).getByText('Frontend, Backend')).toBeInTheDocument();
  expect(within(table).getByText('No required skills')).toBeInTheDocument();
  expect(selectCell(status()).getByText('To-do')).toBeInTheDocument();
  expect(selectCell(assignee()).getByText('Unassigned')).toBeInTheDocument();
  expect(selectCell(assignee(fullStackTask.title)).getByText('Carol')).toBeInTheDocument();
  await waitFor(() => {
    expect(assignee()).toBeEnabled();
  });
  await user.click(assignee());
  expect(
    within(await screen.findByRole('listbox')).getByRole('option', { name: 'Alice' })
  ).toBeInTheDocument();
  await user.keyboard('{Escape}');
  await user.click(assignee(fullStackTask.title));
  const eligible = within(await screen.findByRole('listbox'));
  expect(eligible.getByRole('option', { name: 'Carol' })).toBeInTheDocument();
  expect(eligible.queryByRole('option', { name: 'Alice' })).toBeNull();
});

test('shows subtasks nested under their parent and prevents reopening one under a Done parent', async () => {
  const child = {
    ...createdTask,
    id: 3,
    parentId: createdTask.id,
    title: 'Add the navigation',
    status: 'Done' as const,
  };
  const parent = { ...createdTask, status: 'Done' as const, subtasks: [child] };
  server.use(
    http.get(tasksUrl, () => HttpResponse.json({ data: [parent] })),
    http.patch(`${tasksUrl}/3`, () => HttpResponse.json({ data: child }))
  );
  const user = openPage(false);
  const table = await screen.findByRole('table', { name: 'Tasks' });
  const childStatus = status(child.title);
  expect(within(table).getByRole('rowheader', { name: parent.title })).toBeInTheDocument();
  expect(within(table).getByRole('rowheader', { name: child.title })).toBeInTheDocument();
  expect(childStatus.closest('tr')).toHaveClass('ant-table-row-level-1');

  await user.click(childStatus);
  const options = within(await screen.findByRole('listbox'));
  expect(options.getByRole('option', { name: 'To-do' })).toHaveAttribute('aria-disabled', 'true');
  expect(options.getByRole('option', { name: 'In-Progress' })).toHaveAttribute(
    'aria-disabled',
    'true'
  );
  expect(
    screen.getByLabelText('Reopen the parent task before changing this subtask.')
  ).toBeInTheDocument();
  await user.keyboard('{Escape}');
  expect(selectCell(childStatus).getByText('Done')).toBeInTheDocument();
});

test('explains and disables Done until every direct subtask is complete', async () => {
  const child = { ...createdTask, id: 4, parentId: createdTask.id, title: 'Finish the form' };
  const parent = { ...createdTask, subtasks: [child] };
  server.use(http.get(tasksUrl, () => HttpResponse.json({ data: [parent] })));
  const user = openPage(false);
  const parentStatus = await screen.findByRole('combobox', { name: `Status for ${parent.title}` });

  await user.click(parentStatus);
  expect(
    within(await screen.findByRole('listbox')).getByRole('option', { name: 'Done' })
  ).toHaveAttribute('aria-disabled', 'true');
  expect(
    screen.getByLabelText('Complete all subtasks before marking this task Done.')
  ).toBeInTheDocument();
});

test('sends one field per edit and displays the saved status, assignment and unassignment', async () => {
  const user = openPage();
  const requests: unknown[] = [];
  server.use(
    http.patch(`${tasksUrl}/1`, async ({ request }) => {
      const body: unknown = await request.json();
      requests.push(body);
      const assigned = requests.length === 2;
      return HttpResponse.json({
        data: {
          ...createdTask,
          status: 'In-Progress',
          developerId: assigned ? alice.id : null,
          assignee: assigned ? { id: alice.id, name: alice.name } : null,
        },
      });
    })
  );
  await screen.findByRole('table');
  await choose(user, status(), 'In-Progress');
  await selectCell(status()).findByText('In-Progress');
  await waitFor(() => {
    expect(assignee()).toBeEnabled();
  });
  await choose(user, assignee(), 'Alice');
  await selectCell(assignee()).findByText('Alice');
  await choose(user, assignee(), 'Unassigned');
  await selectCell(assignee()).findByText('Unassigned');
  expect(selectCell(status()).getByText('In-Progress')).toBeInTheDocument();
  expect(requests).toEqual([{ status: 'In-Progress' }, { developerId: 1 }, { developerId: null }]);
});

test('retains the confirmed value and permits retry after a failed edit', async () => {
  const user = openPage();
  server.use(
    http.patch(`${tasksUrl}/1`, () => serverError('Unable to update task'), { once: true }),
    http.patch(`${tasksUrl}/1`, () =>
      HttpResponse.json({ data: { ...createdTask, status: 'Done' } })
    )
  );
  await screen.findByRole('table');
  await choose(user, status(), 'Done');
  const error = await screen.findByRole('alert');
  expect(error).toHaveTextContent('Unable to update task');
  expect(selectCell(status()).getByText('To-do')).toBeInTheDocument();
  await choose(user, status(), 'Done');
  await selectCell(status()).findByText('Done');
  expect(error).not.toBeInTheDocument();
});

test('blocks a second edit on a saving row and preserves concurrent edits on separate rows', async () => {
  const user = openPage();
  const requests: string[] = [];
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  server.use(
    http.patch(`${tasksUrl}/:id`, async ({ params }) => {
      const id = String(params.id);
      requests.push(id);
      if (id === '1') await pending;
      return HttpResponse.json({
        data: { ...(id === '1' ? createdTask : fullStackTask), status: 'Done' },
      });
    })
  );
  await screen.findByRole('table');
  try {
    await choose(user, status(), 'Done');
    await waitFor(() => {
      expect(requests).toEqual(['1']);
    });
    expect(selectCell(status()).getByText('To-do')).toBeInTheDocument();
    expect(status()).toBeDisabled();
    expect(assignee()).toBeDisabled();
    await user.click(status());
    expect(status()).toHaveAttribute('aria-expanded', 'false');
    await choose(user, status(fullStackTask.title), 'Done');
    await selectCell(status(fullStackTask.title)).findByText('Done');
  } finally {
    finish();
  }
  await selectCell(status()).findByText('Done');
  expect(selectCell(status(fullStackTask.title)).getByText('Done')).toBeInTheDocument();
  expect(requests).toEqual(['1', '2']);
});

test('shows loading before the empty state and links to the create form', async () => {
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  server.use(
    http.get(tasksUrl, async () => {
      await pending;
      return HttpResponse.json({ data: [] });
    })
  );
  openPage(false);
  try {
    expect(screen.getByText('Loading tasks…')).toBeInTheDocument();
  } finally {
    finish();
  }
  expect(await screen.findByText('No tasks yet')).toBeInTheDocument();
  expect(
    within(screen.getByRole('main')).getByRole('link', { name: 'Create Task' })
  ).toHaveAttribute('href', '/tasks/new');
});

test('retries a failed task list read', async () => {
  server.use(http.get(tasksUrl, () => serverError('Unable to load tasks'), { once: true }));
  const user = openPage(false);
  expect(await screen.findByText('Unable to load tasks')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Retry tasks' }));
  expect(await screen.findByText('No tasks yet')).toBeInTheDocument();
});

test('keeps status editing available when developers fail to load and retries their read', async () => {
  server.use(
    http.get(tasksUrl, () => HttpResponse.json({ data: [createdTask] })),
    http.get(developersUrl, () => serverError('Unable to load developers'), { once: true }),
    http.get(developersUrl, () => HttpResponse.json({ data: [alice] }))
  );
  const user = openPage(false);
  expect(await screen.findByText('Unable to load developers')).toBeInTheDocument();
  expect(status()).toBeEnabled();
  expect(assignee()).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'Retry developers' }));
  await waitFor(() => {
    expect(assignee()).toBeEnabled();
  });
  await user.click(assignee());
  expect(
    within(await screen.findByRole('listbox')).getByRole('option', { name: 'Alice' })
  ).toBeInTheDocument();
});

test('shows a newly created task after returning to an already visited list', async () => {
  let tasks: (typeof createdTask)[] = [];
  server.use(
    http.get(tasksUrl, () => HttpResponse.json({ data: tasks })),
    http.post(tasksUrl, () => {
      tasks = [createdTask];
      return HttpResponse.json({ data: createdTask }, { status: 201 });
    })
  );
  const user = openPage(false);
  expect(await screen.findByText('No tasks yet')).toBeInTheDocument();
  await user.click(within(screen.getByRole('main')).getByRole('link', { name: 'Create Task' }));
  await user.type(screen.getByRole('textbox', { name: 'Task title' }), createdTask.title);
  await user.click(screen.getByRole('button', { name: 'Create' }));
  expect(await screen.findByRole('heading', { name: 'Tasks' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/tasks');
  expect(await screen.findByRole('rowheader', { name: createdTask.title })).toBeInTheDocument();
});

test('refreshes the list if the user navigates back while creation is in flight', async () => {
  let finish!: () => void;
  const saving = new Promise<void>((resolve) => {
    finish = resolve;
  });
  let saved = false;
  server.use(
    http.get(tasksUrl, () => HttpResponse.json({ data: saved ? [createdTask] : [] })),
    http.post(tasksUrl, async () => {
      await saving;
      saved = true;
      return HttpResponse.json({ data: createdTask }, { status: 201 });
    })
  );
  const user = openPage(false);
  await user.click(within(screen.getByRole('main')).getByRole('link', { name: 'Create Task' }));
  await user.type(await screen.findByLabelText('Task title'), createdTask.title);
  await user.click(screen.getByRole('button', { name: 'Create' }));
  await user.click(screen.getByRole('link', { name: 'Tasks' }));
  expect(await screen.findByText('No tasks yet')).toBeInTheDocument();
  finish();
  expect(await screen.findByRole('rowheader', { name: createdTask.title })).toBeInTheDocument();
});

test('explains when no developer has the generated skill', async () => {
  const task = {
    ...createdTask,
    skillGenerationStatus: 'completed',
    skills: [{ id: 3, name: 'Translation' }],
  };
  server.use(
    http.get(tasksUrl, () => HttpResponse.json({ data: [task] })),
    http.get(developersUrl, () => HttpResponse.json({ data: [alice, carol] }))
  );
  openPage(false);
  expect(
    await screen.findByLabelText('No developer has all the required skills.')
  ).toBeInTheDocument();
  expect(screen.getByText('Translation')).toBeInTheDocument();
  expect(assignee()).toBeDisabled();
  expect(status()).toBeEnabled();
});

test('keeps failed tasks unassigned and available for status edits', async () => {
  server.use(
    http.get(tasksUrl, () =>
      HttpResponse.json({ data: [{ ...createdTask, skillGenerationStatus: 'failed' }] })
    ),
    http.get(developersUrl, () => HttpResponse.json({ data: [alice] }))
  );
  openPage(false);
  expect(await screen.findByText('Skills could not be identified')).toBeInTheDocument();
  expect(status()).toBeEnabled();
  expect(assignee()).toBeDisabled();
  expect(
    screen.getByLabelText(
      'Assignment is unavailable because required skills could not be identified.'
    )
  ).toBeInTheDocument();
});

test('polls for nested generation, updates skills and enables eligible assignments', async () => {
  const title = 'Build the API';
  const child = { ...createdTask, id: 3, parentId: 1, title };
  let finish!: () => void;
  const pendingEdit = new Promise<void>((resolve) => {
    finish = resolve;
  });
  let completed = false;
  server.use(
    http.patch(`${tasksUrl}/3`, async () => {
      await pendingEdit;
      return HttpResponse.json({
        data: { ...child, status: 'In-Progress', skillGenerationStatus: 'pending' },
      });
    }),
    http.get(tasksUrl, () => {
      const task = completed
        ? { ...child, skillGenerationStatus: 'completed', skills: [backend] }
        : { ...child, skillGenerationStatus: 'pending' };
      return HttpResponse.json({ data: [{ ...createdTask, subtasks: [task] }] });
    }),
    http.get(developersUrl, () => HttpResponse.json({ data: [alice, carol] }))
  );
  const user = openPage(false);
  expect(await screen.findByText('Waiting for skills')).toBeInTheDocument();
  expect(assignee(title)).toBeDisabled();
  expect(status(title)).toBeEnabled();
  try {
    await choose(user, status(title), 'In-Progress');
    completed = true;
    expect(await screen.findByText('Backend', {}, { timeout: 4500 })).toBeInTheDocument();
  } finally {
    finish();
  }
  // The earlier status response must not overwrite skills discovered by polling.
  await selectCell(status(title)).findByText('In-Progress');
  expect(screen.getByText('Backend')).toBeInTheDocument();
  await user.click(assignee(title));
  const eligible = within(await screen.findByRole('listbox'));
  expect(eligible.getByRole('option', { name: 'Carol' })).toBeInTheDocument();
  expect(eligible.queryByRole('option', { name: 'Alice' })).toBeNull();
}, 7000);

test('keeps the draft and refreshes its skill options when generation finishes', async () => {
  let completed = false;
  server.use(
    http.get(tasksUrl, () =>
      HttpResponse.json({
        data: [
          {
            ...createdTask,
            skillGenerationStatus: completed ? 'completed' : 'processing',
            skills: completed ? [backend] : [],
          },
        ],
      })
    ),
    http.get(skillsUrl, () =>
      HttpResponse.json({ data: completed ? [frontend, backend] : [frontend] })
    )
  );
  const user = openPage(false);
  expect(await screen.findByText('Identifying skills…')).toBeInTheDocument();
  expect(assignee()).toBeDisabled();
  await user.click(within(screen.getByRole('main')).getByRole('link', { name: 'Create Task' }));
  const draft = await screen.findByLabelText('Task title');
  await user.type(draft, 'Design');
  await user.click(screen.getByRole('combobox', { name: 'Skills' }));
  expect(await screen.findByText('Frontend')).toBeInTheDocument();
  completed = true;
  expect(await screen.findByText('Backend', {}, { timeout: 4500 })).toBeInTheDocument();
  expect(draft).toHaveValue('Design');
}, 7000);
