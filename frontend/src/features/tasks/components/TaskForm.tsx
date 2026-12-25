import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { Alert, Button, Card, Flex, Form, Popconfirm, Tag, Tooltip } from 'antd';
import type { FormInstance } from 'antd';
import { memo, useId, useMemo, useState } from 'react';

import { TaskDraftFields } from '@/features/tasks/components/TaskDraftFields';
import {
  hasIncompleteDescendant,
  type DraftTask,
  type DraftTaskFields,
  type DraftValues,
} from '@/features/tasks/taskDraft';
import {
  getAddSubtaskReason,
  getEligibleDevelopers,
  subtreeHasDraftData,
} from '@/features/tasks/taskFormUtils';
import { useTaskDraft } from '@/features/tasks/useTaskDraft';
import {
  useTaskFormSubmission,
  type TaskDraftFormValues,
} from '@/features/tasks/useTaskFormSubmission';
import { useTaskSubmissionErrors } from '@/features/tasks/useTaskSubmissionErrors';
import type { ApiError } from '@/types/api';
import type { Developer } from '@/types/developer';
import { type CreateTaskInput, type Skill, type TaskConstraints } from '@/types/task';

interface TaskFormProps {
  constraints: TaskConstraints;
  skills?: readonly Skill[] | undefined;
  developers?: readonly Developer[] | undefined;
  loadingSkills?: boolean;
  loadingDevelopers?: boolean;
  isSubmitting?: boolean;
  submissionError?: ApiError | undefined;
  onSubmit: (input: CreateTaskInput) => void;
  onDraftChange?: () => void;
}

interface DraftTaskCardProps {
  task: DraftTask;
  depth: number;
  atTaskLimit: boolean;
  constraints: TaskConstraints;
  form: FormInstance<TaskDraftFormValues>;
  developers?: readonly Developer[] | undefined;
  skills?: readonly Skill[] | undefined;
  loadingSkills: boolean;
  loadingDevelopers: boolean;
  isSubmitting: boolean;
  collapsed: ReadonlySet<string>;
  nodeErrors: Readonly<Record<string, string[]>>;
  errorKeys: ReadonlySet<string>;
  onToggle: (key: string) => void;
  onAdd: (key: string) => void;
  onRemove: (key: string) => void;
  values: DraftValues;
}

interface TaskCardActionsProps {
  task: DraftTask;
  form: FormInstance<TaskDraftFormValues>;
  status: DraftTaskFields['status'];
  hasIncompleteChildren: boolean;
  isCollapsed: boolean;
  isRoot: boolean;
  isSubmitting: boolean;
  onToggle: (key: string) => void;
  onRemove: (key: string) => void;
}

function TaskAddButton({
  disabled,
  hasChildren,
  reason,
  onClick,
}: {
  disabled: boolean;
  hasChildren: boolean;
  reason: string | undefined;
  onClick: () => void;
}) {
  return (
    <Flex justify="end" style={{ marginBottom: hasChildren ? 12 : 0 }}>
      <Tooltip title={reason}>
        <Button icon={<PlusOutlined aria-hidden />} disabled={disabled} onClick={onClick}>
          Add subtask
        </Button>
      </Tooltip>
    </Flex>
  );
}

function TaskErrorAlerts({ messages }: { messages: readonly string[] | undefined }) {
  return messages?.map((message, index) => (
    <Alert
      key={`${String(index)}-${message}`}
      type="error"
      showIcon
      title={message}
      style={{ marginBottom: 12 }}
    />
  ));
}

function TaskCardActions({
  task,
  form,
  status,
  hasIncompleteChildren,
  isCollapsed,
  isRoot,
  isSubmitting,
  onToggle,
  onRemove,
}: TaskCardActionsProps) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  return (
    <Flex gap="small" wrap="wrap" justify="end">
      {status === 'Done' && hasIncompleteChildren && <Tag color="error">Incomplete subtasks</Tag>}
      <Button
        disabled={isSubmitting}
        onClick={() => {
          onToggle(task.key);
        }}
      >
        {isCollapsed ? 'Expand' : 'Collapse'}
      </Button>
      {!isRoot && (
        <Popconfirm
          open={confirmOpen}
          title="Remove this subtask and its descendants?"
          description="Draft information in this branch will be discarded."
          okText="Remove"
          cancelText="Cancel"
          onOpenChange={(open) => {
            if (!open) {
              setConfirmOpen(false);
              return;
            }
            const current = form.getFieldsValue(true) as Partial<TaskDraftFormValues>;
            if (!subtreeHasDraftData(task, current.nodes ?? {})) {
              onRemove(task.key);
              return;
            }
            setConfirmOpen(true);
          }}
          onConfirm={() => {
            onRemove(task.key);
          }}
        >
          <Button danger icon={<DeleteOutlined aria-hidden />} disabled={isSubmitting}>
            Remove
          </Button>
        </Popconfirm>
      )}
    </Flex>
  );
}

const DraftTaskCard = memo(function DraftTaskCard({
  task,
  depth,
  atTaskLimit,
  constraints,
  form,
  developers,
  skills,
  loadingSkills,
  loadingDevelopers,
  isSubmitting,
  collapsed,
  nodeErrors,
  errorKeys,
  onToggle,
  onAdd,
  onRemove,
  values,
}: DraftTaskCardProps) {
  const prefix = ['nodes', task.key] as const;
  const taskFields = Form.useWatch<DraftTaskFields | undefined>(prefix, form) ?? {};
  const requiredSkills = taskFields.skills ?? [];
  const status = taskFields.status;
  const hasIncompleteChildren = hasIncompleteDescendant(task, values);
  const isCollapsed = collapsed.has(task.key) && !errorKeys.has(task.key);
  const isRoot = depth === 1;
  const addReason = getAddSubtaskReason(depth, atTaskLimit, constraints);
  return (
    <Card
      size="small"
      title={isRoot ? 'Task' : 'Subtask'}
      style={{ marginInlineStart: isRoot ? 0 : 14, minWidth: 0 }}
      extra={
        <TaskCardActions
          task={task}
          form={form}
          status={status}
          hasIncompleteChildren={hasIncompleteChildren}
          isCollapsed={isCollapsed}
          isRoot={isRoot}
          isSubmitting={isSubmitting}
          onToggle={onToggle}
          onRemove={onRemove}
        />
      }
    >
      <TaskErrorAlerts messages={nodeErrors[task.key]} />
      <div hidden={isCollapsed}>
        <TaskDraftFields
          prefix={prefix}
          skills={skills}
          developers={developers}
          loadingSkills={loadingSkills}
          loadingDevelopers={loadingDevelopers}
          isSubmitting={isSubmitting}
          requiredSkills={requiredSkills}
          status={status}
          hasIncompleteChildren={hasIncompleteChildren}
        />
        <TaskAddButton
          disabled={isSubmitting || addReason !== undefined}
          hasChildren={task.subtasks.length > 0}
          reason={addReason}
          onClick={() => {
            onAdd(task.key);
          }}
        />
        {task.subtasks.map((child) => (
          <div key={child.key} style={{ marginTop: 12 }}>
            <DraftTaskCard
              task={child}
              depth={depth + 1}
              atTaskLimit={atTaskLimit}
              constraints={constraints}
              form={form}
              developers={developers}
              skills={skills}
              loadingSkills={loadingSkills}
              loadingDevelopers={loadingDevelopers}
              isSubmitting={isSubmitting}
              collapsed={collapsed}
              nodeErrors={nodeErrors}
              errorKeys={errorKeys}
              onToggle={onToggle}
              onAdd={onAdd}
              onRemove={onRemove}
              values={values}
            />
          </div>
        ))}
      </div>
    </Card>
  );
});

export function TaskForm({
  constraints,
  skills,
  developers,
  loadingSkills = false,
  loadingDevelopers = false,
  isSubmitting = false,
  submissionError,
  onSubmit,
  onDraftChange,
}: TaskFormProps) {
  const formId = useId();
  const [form] = Form.useForm<TaskDraftFormValues>();
  const [statusRevision, setStatusRevision] = useState(0);
  const { root, taskCount, collapsed, add, remove, toggle, expandErrors } = useTaskDraft(
    form,
    constraints,
    onDraftChange
  );
  const formSnapshot = useMemo(() => {
    const stored = form.getFieldsValue(true) as Partial<TaskDraftFormValues>;
    return { revision: statusRevision, nodes: stored.nodes ?? {} };
  }, [form, statusRevision]);
  const values = formSnapshot.nodes;
  const mappedSubmissionError = useTaskSubmissionErrors(form, root, submissionError);
  const { finish, finishFailed } = useTaskFormSubmission(form, root, onSubmit, expandErrors);

  function onValuesChange(changed: Partial<TaskDraftFormValues>, current: TaskDraftFormValues) {
    const changedNodes = Object.values(changed.nodes ?? {});
    if (changedNodes.some((fields) => 'status' in fields)) {
      setStatusRevision((revision) => revision + 1);
    }
    onDraftChange?.();
    for (const [key, fields] of Object.entries(changed.nodes ?? {})) {
      if (!('skills' in fields)) continue;
      const selectedId = current.nodes[key]?.developerId;
      if (
        selectedId !== undefined &&
        !getEligibleDevelopers(developers, fields.skills ?? []).some(({ id }) => id === selectedId)
      ) {
        form.setFieldValue(['nodes', key, 'developerId'], undefined);
      }
    }
  }

  return (
    <Form<TaskDraftFormValues>
      form={form}
      name={formId}
      layout="vertical"
      requiredMark
      styles={{ help: { paddingInlineEnd: '12ch' } }}
      initialValues={{ nodes: { root: {} } }}
      onValuesChange={onValuesChange}
      onFinish={finish}
      onFinishFailed={finishFailed}
    >
      <Flex vertical gap="small">
        {mappedSubmissionError.unmappedErrors.map((message, index) => (
          <Alert key={`unmapped-${String(index)}`} type="error" showIcon title={message} />
        ))}
        <TypographyCount count={taskCount} max={constraints.maxTasks} />
        <DraftTaskCard
          task={root}
          depth={1}
          atTaskLimit={taskCount >= constraints.maxTasks}
          constraints={constraints}
          form={form}
          developers={developers}
          skills={skills}
          loadingSkills={loadingSkills}
          loadingDevelopers={loadingDevelopers}
          isSubmitting={isSubmitting}
          collapsed={collapsed}
          nodeErrors={mappedSubmissionError.nodeErrors}
          errorKeys={mappedSubmissionError.invalidKeys}
          onToggle={toggle}
          onAdd={add}
          onRemove={remove}
          values={values}
        />
        <Flex justify="end" style={{ marginTop: 8 }}>
          <Button
            type="primary"
            size="large"
            htmlType="submit"
            disabled={isSubmitting}
            loading={isSubmitting}
          >
            Create
          </Button>
        </Flex>
      </Flex>
    </Form>
  );
}

function TypographyCount({ count, max }: { count: number; max: number }) {
  return (
    <div aria-live="polite">
      Tasks {count} / {max}
    </div>
  );
}
