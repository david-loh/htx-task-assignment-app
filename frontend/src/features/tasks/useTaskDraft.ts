import type { FormInstance } from 'antd';
import { useCallback, useEffect, useRef, useState } from 'react';

import {
  addDraftSubtask,
  collectDraftKeys,
  countDraftTasks,
  removeDraftSubtree,
  type DraftTask,
  type DraftValues,
} from '@/features/tasks/taskDraft';
import type { TaskConstraints } from '@/types/task';

interface FormValues {
  nodes: DraftValues;
}

export function useTaskDraft(
  form: FormInstance<FormValues>,
  constraints: TaskConstraints,
  onDraftChange?: () => void
) {
  const [root, setRoot] = useState<DraftTask>({ key: 'root', subtasks: [] });
  const rootRef = useRef(root);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const nextKey = useRef(0);
  const draftChangeRef = useRef(onDraftChange);
  useEffect(() => {
    rootRef.current = root;
  }, [root]);
  useEffect(() => {
    draftChangeRef.current = onDraftChange;
  }, [onDraftChange]);
  const taskCount = countDraftTasks(root);

  const add = useCallback(
    (parentKey: string) => {
      const currentDepth = findDepth(rootRef.current, parentKey);
      if (
        currentDepth === 0 ||
        countDraftTasks(rootRef.current) >= constraints.maxTasks ||
        currentDepth >= constraints.maxDepth
      ) {
        return;
      }
      nextKey.current += 1;
      const childKey = `draft-${String(nextKey.current)}`;
      setRoot((current) =>
        countDraftTasks(current) >= constraints.maxTasks ||
        findDepth(current, parentKey) >= constraints.maxDepth
          ? current
          : addDraftSubtask(current, parentKey, childKey)
      );
      draftChangeRef.current?.();
    },
    [constraints.maxDepth, constraints.maxTasks]
  );

  const remove = useCallback(
    (key: string) => {
      if (key === rootRef.current.key) return;
      const task = findTask(rootRef.current, key);
      if (!task) return;
      const keys = collectDraftKeys(task);
      form.setFields(
        keys.flatMap((draftKey) =>
          (['title', 'skills', 'developerId', 'status'] as const).map((field) => ({
            name: ['nodes', draftKey, field],
            errors: [],
          }))
        )
      );
      keys.forEach((draftKey) => {
        form.setFieldValue(['nodes', draftKey], undefined);
      });
      setCollapsed(
        (current) => new Set([...current].filter((draftKey) => !keys.includes(draftKey)))
      );
      setRoot((current) => removeDraftSubtree(current, key));
      draftChangeRef.current?.();
    },
    [form]
  );

  const toggle = useCallback((key: string) => {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  function expandErrors(keys: ReadonlySet<string>) {
    const affected = new Set(keys);
    function addAncestors(task: DraftTask): boolean {
      let hasAffectedDescendant = false;
      for (const child of task.subtasks) {
        if (addAncestors(child)) hasAffectedDescendant = true;
      }
      if (hasAffectedDescendant) affected.add(task.key);
      return keys.has(task.key) || hasAffectedDescendant;
    }
    addAncestors(root);
    setCollapsed((current) => new Set([...current].filter((key) => !affected.has(key))));
  }

  return {
    root,
    taskCount,
    collapsed,
    add,
    remove,
    toggle,
    expandErrors,
  };
}

function findTask(task: DraftTask, key: string): DraftTask | undefined {
  if (task.key === key) return task;
  for (const child of task.subtasks) {
    const found = findTask(child, key);
    if (found) return found;
  }
  return undefined;
}

function findDepth(task: DraftTask, key: string, depth = 1): number {
  if (task.key === key) return depth;
  for (const child of task.subtasks) {
    const found = findDepth(child, key, depth + 1);
    if (found > 0) return found;
  }
  return 0;
}
