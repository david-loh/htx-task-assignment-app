import type { FormInstance } from 'antd';
import { useCallback } from 'react';

import {
  buildCreateTaskInput,
  collectDraftKeys,
  type DraftTask,
  type DraftValues,
} from './taskDraft';
import type { CreateTaskInput } from '@/types/task';

export interface TaskDraftFormValues {
  nodes: DraftValues;
}

type NamePath = (string | number)[];

interface ValidationFailure {
  errorFields: { name: NamePath }[];
}

export function useTaskFormSubmission(
  form: FormInstance<TaskDraftFormValues>,
  root: DraftTask,
  onSubmit: (input: CreateTaskInput) => void,
  expandErrors: (keys: ReadonlySet<string>) => void
) {
  const finish = useCallback(
    (values: TaskDraftFormValues) => {
      onSubmit(buildCreateTaskInput(root, values.nodes));
    },
    [onSubmit, root]
  );

  const finishFailed = useCallback(
    (info: ValidationFailure) => {
      const firstError = info.errorFields[0];
      if (!firstError) return;
      const keys = collectDraftKeys(root);
      const invalidKeys = new Set(
        info.errorFields.flatMap(({ name }) => keys.filter((key) => name.includes(key)))
      );
      if (invalidKeys.size === 0) return;
      expandErrors(invalidKeys);
      requestAnimationFrame(() => {
        form.scrollToField(firstError.name, { behavior: 'smooth', block: 'center' });
      });
    },
    [expandErrors, form, root]
  );

  return { finish, finishFailed };
}
