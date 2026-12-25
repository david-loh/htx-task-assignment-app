import type { FormInstance } from 'antd';
import { useEffect, useMemo, useRef } from 'react';

import { draftPathMap, type DraftTask, type DraftTaskFields } from './taskDraft';
import type { TaskDraftFormValues } from '@/features/tasks/useTaskFormSubmission';
import type { ApiError } from '@/types/api';

type NamePath = (string | number)[];

export interface MappedSubmissionError {
  nodeErrors: Record<string, string[]>;
  unmappedErrors: string[];
  fieldErrors: { name: ['nodes', string, keyof DraftTaskFields]; errors: string[] }[];
  invalidKeys: ReadonlySet<string>;
  firstField: NamePath | undefined;
  firstNode: string | undefined;
}

const fields = ['title', 'skills', 'developerId', 'status'] as const;
const noSubmissionError: MappedSubmissionError = {
  nodeErrors: {},
  unmappedErrors: [],
  fieldErrors: [],
  invalidKeys: new Set(),
  firstField: undefined,
  firstNode: undefined,
};

export function useTaskSubmissionErrors(
  form: FormInstance<TaskDraftFormValues>,
  root: DraftTask,
  submissionError?: ApiError
) {
  const previousFieldErrors = useRef<MappedSubmissionError['fieldErrors']>([]);
  const mapped = useMemo(() => mapSubmissionError(root, submissionError), [root, submissionError]);

  useEffect(() => {
    if (previousFieldErrors.current.length) {
      form.setFields(previousFieldErrors.current.map(({ name }) => ({ name, errors: [] })));
    }
    if (mapped.fieldErrors.length) form.setFields(mapped.fieldErrors);
    previousFieldErrors.current = mapped.fieldErrors;
    if (mapped.firstNode) {
      requestAnimationFrame(() => {
        form.scrollToField(mapped.firstField ?? ['nodes', mapped.firstNode], {
          behavior: 'smooth',
          block: 'center',
        });
      });
    }
  }, [form, mapped]);

  return mapped;
}

function mapSubmissionError(task: DraftTask, error?: ApiError): MappedSubmissionError {
  if (!error?.error.details?.length) return noSubmissionError;
  const nodeErrors: Record<string, string[]> = {};
  const unmappedErrors: string[] = [];
  const fieldErrors: MappedSubmissionError['fieldErrors'] = [];
  const invalidKeys = new Set<string>();
  let firstField: NamePath | undefined;
  let firstNode: string | undefined;
  const paths = draftPathMap(task);

  for (const detail of error.error.details) {
    const parts = detail.path.split('.').filter(Boolean);
    let nodeKey: string | undefined;
    let remaining = parts;
    for (let length = parts.length; length >= 0; length--) {
      const found = paths.get(parts.slice(0, length).join('.'));
      if (found !== undefined) {
        nodeKey = found;
        remaining = parts.slice(length);
        break;
      }
    }
    if (nodeKey === undefined) {
      unmappedErrors.push(detail.message);
      continue;
    }
    firstNode ??= nodeKey;
    invalidKeys.add(nodeKey);
    const nodePath = parts.slice(0, parts.length - remaining.length).join('.');
    for (const [ancestorPath, ancestorKey] of paths) {
      if (
        ancestorPath !== nodePath &&
        (ancestorPath === '' || nodePath.startsWith(`${ancestorPath}.subtasks.`))
      ) {
        invalidKeys.add(ancestorKey);
      }
    }
    const field = remaining[0];
    if (field && fields.includes(field as (typeof fields)[number])) {
      const name: ['nodes', string, keyof DraftTaskFields] = [
        'nodes',
        nodeKey,
        field as keyof DraftTaskFields,
      ];
      fieldErrors.push({ name, errors: [detail.message] });
      firstField ??= name;
    } else {
      nodeErrors[nodeKey] = [...(nodeErrors[nodeKey] ?? []), detail.message];
    }
  }
  return { nodeErrors, unmappedErrors, fieldErrors, invalidKeys, firstField, firstNode };
}
