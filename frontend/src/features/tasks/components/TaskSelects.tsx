import { InfoCircleOutlined } from '@ant-design/icons';
import { Badge, Flex, Select, Tooltip, type BadgeProps } from 'antd';

import type { Developer } from '@/types/developer';
import { TASK_STATUSES, type Task, type TaskStatus } from '@/types/task';

const statusOptions = TASK_STATUSES.map((value) => ({ value, label: value }));
const statusColors = {
  'To-do': 'default',
  'In-Progress': 'warning',
  Done: 'success',
} satisfies Record<TaskStatus, NonNullable<BadgeProps['status']>>;

interface TaskSelectProps {
  task: Task;
  saving: boolean;
}

function SelectionHint({ reason }: { reason: string }) {
  return (
    <Tooltip title={reason}>
      <InfoCircleOutlined
        aria-label={reason}
        tabIndex={0}
        style={{ color: 'var(--ant-color-text-tertiary)', flex: 'none' }}
      />
    </Tooltip>
  );
}

export function TaskStatusSelect({
  task,
  saving,
  onChange,
  parentStatus,
}: TaskSelectProps & {
  onChange: (status: TaskStatus) => void;
  parentStatus?: TaskStatus;
}) {
  const blockedByParent = parentStatus === 'Done';
  const hasIncompleteSubtasks =
    task.subtasks?.some((subtask) => subtask.status !== 'Done') ?? false;
  let reason: string | undefined;
  if (blockedByParent) reason = 'Reopen the parent task before changing this subtask.';
  else if (hasIncompleteSubtasks) reason = 'Complete all subtasks before marking this task Done.';
  const options = statusOptions.map((option) => ({
    ...option,
    disabled:
      (hasIncompleteSubtasks && option.value === 'Done') ||
      (blockedByParent && option.value !== 'Done'),
  }));

  return (
    <Flex align="center" gap={6}>
      <Select<TaskStatus>
        aria-label={`Status for ${task.title}`}
        style={{ flex: 1, minWidth: 0 }}
        value={task.status}
        disabled={saving}
        options={options}
        virtual={false}
        labelRender={({ label }) => <Badge status={statusColors[task.status]} text={label} />}
        onChange={onChange}
      />
      {reason && <SelectionHint reason={reason} />}
    </Flex>
  );
}

const unassigned = '';

export function TaskAssigneeSelect({
  task,
  saving,
  developers,
  onChange,
}: TaskSelectProps & {
  developers: readonly Developer[] | undefined;
  onChange: (developerId: number | null) => void;
}) {
  const options = (developers ?? [])
    .filter((developer) =>
      task.skills.every((required) => developer.skills.some((skill) => skill.id === required.id))
    )
    .map(({ id, name }) => ({ value: id, label: name }));
  const assignee = task.assignee;
  let reason: string | undefined;
  if (task.skillGenerationStatus === 'failed') {
    reason = 'Assignment is unavailable because required skills could not be identified.';
  } else if (
    task.skillGenerationStatus === 'pending' ||
    task.skillGenerationStatus === 'processing'
  ) {
    reason = 'Assignment is available after skills are identified.';
  } else if (developers && !assignee && !options.length) {
    reason = 'No developer has all the required skills.';
  }
  const savedOption =
    assignee && !options.some(({ value }) => value === assignee.id)
      ? [{ value: assignee.id, label: assignee.name, disabled: true }]
      : [];

  return (
    <Flex gap={6} align="center">
      <Select<number | typeof unassigned>
        aria-label={`Assignee for ${task.title}`}
        style={{ flex: 1, minWidth: 0 }}
        value={task.developerId ?? unassigned}
        disabled={saving || developers === undefined || Boolean(reason)}
        options={[{ value: unassigned, label: 'Unassigned' }, ...savedOption, ...options]}
        virtual={false}
        onChange={(value) => {
          onChange(value === unassigned ? null : value);
        }}
      />
      {reason && <SelectionHint reason={reason} />}
    </Flex>
  );
}
