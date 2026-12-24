import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';

import { TaskForm } from './TaskForm';

function setup() {
  const onSubmit = vi.fn();
  const user = userEvent.setup();
  render(<TaskForm onSubmit={onSubmit} />);
  const title = screen.getByRole('textbox', { name: 'Task title' });
  const submit = screen.getByRole('button', { name: 'Create' });
  return { onSubmit, user, title, submit };
}

test('counts and submits the trimmed title', async () => {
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
