import { act, renderHook } from '@testing-library/react';
import { Form } from 'antd';
import { expect, test } from 'vitest';

import { useTaskDraft } from './useTaskDraft';
import type { TaskDraftFormValues } from './useTaskFormSubmission';

test('expands every collapsed branch that contains a validation error', () => {
  const { result } = renderHook(() => {
    const [form] = Form.useForm<TaskDraftFormValues>();
    return useTaskDraft(form, { maxDepth: 5, maxTasks: 20 });
  });

  act(() => {
    result.current.add('root');
    result.current.add('root');
  });
  const [first, second] = result.current.root.subtasks;
  if (!first || !second) throw new Error('Expected two sibling drafts');
  act(() => {
    result.current.add(first.key);
    result.current.add(second.key);
    result.current.toggle(first.key);
    result.current.toggle(second.key);
  });
  const invalidKeys = result.current.root.subtasks.flatMap((branch) =>
    branch.subtasks.map((leaf) => leaf.key)
  );
  expect(invalidKeys).toHaveLength(2);
  expect(result.current.collapsed).toEqual(new Set([first.key, second.key]));

  act(() => {
    result.current.expandErrors(new Set(invalidKeys));
  });

  expect(result.current.collapsed.size).toBe(0);
});

test('stops adding siblings at the configured limit, including batched additions', () => {
  const maxTasks = 20;
  const { result } = renderHook(() => {
    const [form] = Form.useForm<TaskDraftFormValues>();
    return useTaskDraft(form, { maxDepth: 5, maxTasks });
  });

  act(() => {
    for (let index = 0; index < maxTasks + 1; index++) {
      result.current.add('root');
    }
  });

  expect(result.current.taskCount).toBe(maxTasks);
  expect(result.current.root.subtasks).toHaveLength(maxTasks - 1);
  const fullDraft = result.current.root;
  act(() => {
    result.current.add('root');
  });
  expect(result.current.root).toBe(fullDraft);
});
