import { expect, test } from 'vitest';

import {
  addDraftSubtask,
  buildCreateTaskInput,
  collectDraftKeys,
  countDraftTasks,
  draftPathMap,
  hasIncompleteDescendant,
  removeDraftSubtree,
  type DraftTask,
  type DraftValues,
} from './taskDraft';

const initial: DraftTask = {
  key: 'root',
  subtasks: [
    { key: 'left', subtasks: [{ key: 'leaf', subtasks: [] }] },
    { key: 'right', subtasks: [] },
  ],
};

test('adds and removes a whole subtree without changing sibling identity', () => {
  const added = addDraftSubtask(initial, 'right', 'new');
  expect(countDraftTasks(added)).toBe(5);
  expect(added.subtasks.map(({ key }) => key)).toEqual(['left', 'right']);
  const removed = removeDraftSubtree(added, 'left');
  expect(collectDraftKeys(removed)).toEqual(['root', 'right', 'new']);
});

test('builds nested create payloads from stable draft keys', () => {
  expect(
    buildCreateTaskInput(initial, {
      root: { title: ' Root ' },
      left: { title: 'Left', skills: ['Frontend'] },
      leaf: { title: 'Leaf', status: 'Done' },
      right: { title: 'Right' },
    })
  ).toEqual({
    title: 'Root',
    subtasks: [
      { title: 'Left', skills: ['Frontend'], subtasks: [{ title: 'Leaf', status: 'Done' }] },
      { title: 'Right' },
    ],
  });
});

test('checks descendant completion and maps hierarchy paths to draft keys', () => {
  const values: DraftValues = {
    root: { status: 'Done' },
    left: { status: 'Done' },
    leaf: { status: 'Done' },
    right: { status: 'To-do' },
  };
  expect(hasIncompleteDescendant(initial, values)).toBe(true);
  values.right = { status: 'Done' };
  expect(hasIncompleteDescendant(initial, values)).toBe(false);
  expect(draftPathMap(initial).get('subtasks.0.subtasks.0')).toBe('leaf');
});
