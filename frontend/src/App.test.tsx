import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test } from 'vitest';

import App from './App';

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

test('opens the task list at home with the list link selected', async () => {
  render(<App />);

  const header = screen.getByRole('banner');
  expect(within(header).getByText('Task Assignment')).toBeInTheDocument();
  const nav = within(header).getByRole('navigation', { name: 'Primary' });
  expect(await screen.findByRole('heading', { name: 'Tasks' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/tasks');
  expect(within(nav).getByRole('link', { current: 'page' })).toHaveTextContent('Tasks');
  expect(within(nav).getAllByRole('link')).toHaveLength(2);
});

test('switches pages and highlights only the current link while keeping the header', async () => {
  const user = userEvent.setup();
  window.history.replaceState(null, '', '/tasks/new');
  render(<App />);

  const header = screen.getByRole('banner');
  const nav = within(screen.getByRole('navigation', { name: 'Primary' }));
  expect(screen.getByRole('heading', { name: 'Create Task(s)' })).toBeInTheDocument();
  expect(nav.getByRole('link', { current: 'page' })).toHaveTextContent('Create Task');

  await user.click(nav.getByRole('link', { name: 'Tasks' }));
  expect(window.location.pathname).toBe('/tasks');
  expect(screen.getByRole('heading', { name: 'Tasks' })).toBeInTheDocument();
  expect(nav.getByRole('link', { current: 'page' })).toHaveTextContent('Tasks');

  await user.click(nav.getByRole('link', { name: 'Create Task' }));
  expect(window.location.pathname).toBe('/tasks/new');
  expect(screen.getByRole('heading', { name: 'Create Task(s)' })).toBeInTheDocument();
  expect(nav.getByRole('link', { current: 'page' })).toHaveTextContent('Create Task');
  expect(screen.getByRole('banner')).toBe(header);
});

test('returns home from a 404 without remounting the header', async () => {
  const user = userEvent.setup();
  window.history.replaceState(null, '', '/tasks/missing');
  render(<App />);

  const header = screen.getByRole('banner');
  expect(screen.getByRole('heading', { name: '404 Not Found' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { current: 'page' })).not.toBeInTheDocument();
  const home = screen.getByRole('link', { name: 'Back home' });
  expect(home).toHaveAttribute('href', '/');

  await user.click(home);

  expect(await screen.findByRole('heading', { name: 'Tasks' })).toBeInTheDocument();
  expect(screen.getByRole('banner')).toBe(header);
});
