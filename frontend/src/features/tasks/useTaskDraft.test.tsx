import { act, renderHook } from '@testing-library/react';
import { Form } from 'antd';
import { expect, test } from 'vitest';

import { useTaskDraft } from './useTaskDraft';
import type { TaskDraftFormValues } from './useTaskFormSubmission';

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
