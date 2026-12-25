import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';

import { TaskForm } from './TaskForm';

function at<T>(items: readonly T[], index: number): T {
  const item = items[index];
  if (item === undefined) throw new Error(`Expected item at index ${String(index)}`);
  return item;
}

function setup() {
  const onSubmit = vi.fn();
  const user = userEvent.setup();
  render(<TaskForm constraints={{ maxDepth: 5, maxTasks: 20 }} onSubmit={onSubmit} />);
  const title = screen.getByRole('textbox', { name: 'Task title' });
  const submit = screen.getByRole('button', { name: 'Create' });
  return { onSubmit, user, title, submit };
}

test('counts and submits a trimmed root title', async () => {
  const { onSubmit, user, title, submit } = setup();
  await user.type(title, '  Build a form  ');
  expect(screen.getByText('12 / 500')).toBeInTheDocument();
  await user.click(submit);
  await waitFor(() => {
    expect(onSubmit).toHaveBeenCalledWith({ title: 'Build a form' });
  });
});

test.each([
  ['', 'Task title is required'],
  ['   ', 'Task title is required'],
  ['A\0B', 'Task title must not contain a null character'],
  ['x'.repeat(501), 'Task title must be 500 characters or fewer'],
])('blocks invalid input (case %#)', async (value, message) => {
  const { onSubmit, user, title, submit } = setup();
  fireEvent.change(title, { target: { value } });
  await user.click(submit);
  expect(await screen.findByText(message)).toBeInTheDocument();
  expect(onSubmit).not.toHaveBeenCalled();
});

test('accepts exactly 500 characters', async () => {
  const { onSubmit, user, title, submit } = setup();
  const value = 'x'.repeat(500);
  fireEvent.change(title, { target: { value } });
  await user.click(submit);
  await waitFor(() => {
    expect(onSubmit).toHaveBeenCalledWith({ title: value });
  });
});

test('collapses the clicked task and its descendant branch', async () => {
  const { user } = setup();
  await user.click(screen.getByRole('button', { name: 'Add subtask' }));
  const titles = screen.getAllByRole('textbox', { name: 'Task title' });
  await user.type(at(titles, 1), 'Child task');
  await user.click(at(screen.getAllByRole('button', { name: 'Collapse' }), 0));

  expect(screen.queryAllByRole('textbox', { name: 'Task title' })).toHaveLength(0);
  expect(screen.getByRole('button', { name: 'Expand' })).toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: 'Expand' }));
  expect(screen.getAllByRole('textbox', { name: 'Task title' })).toHaveLength(2);
  expect(at(screen.getAllByRole('textbox', { name: 'Task title' }), 1)).toHaveValue('Child task');
});
