import { Badge, Select, type BadgeProps } from 'antd';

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

export function TaskStatusSelect({
  task,
  saving,
  onChange,
}: TaskSelectProps & { onChange: (status: TaskStatus) => void }) {
  return (
    <Select<TaskStatus>
      aria-label={`Status for ${task.title}`}
      style={{ width: '100%' }}
      value={task.status}
      disabled={saving}
      options={statusOptions}
      virtual={false}
      labelRender={({ label }) => <Badge status={statusColors[task.status]} text={label} />}
      onChange={onChange}
    />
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
  const savedOption =
    assignee && !options.some(({ value }) => value === assignee.id)
      ? [{ value: assignee.id, label: assignee.name, disabled: true }]
      : [];

  return (
    <Select<number | typeof unassigned>
      aria-label={`Assignee for ${task.title}`}
      style={{ width: '100%' }}
      value={task.developerId ?? unassigned}
      disabled={saving || developers === undefined}
      options={[{ value: unassigned, label: 'Unassigned' }, ...savedOption, ...options]}
      virtual={false}
      onChange={(value) => {
        onChange(value === unassigned ? null : value);
      }}
    />
  );
}
