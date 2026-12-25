import { WarningOutlined } from '@ant-design/icons';
import { Alert, Flex, Table, Typography, type TableColumnsType } from 'antd';

import { TaskAssigneeSelect, TaskStatusSelect } from './TaskSelects';
import { useUpdateTask } from '@/features/tasks/useUpdateTask';
import type { Developer } from '@/types/developer';
import type { Task } from '@/types/task';

interface TaskTableProps {
  tasks: readonly Task[];
  developers: readonly Developer[] | undefined;
}

function TaskSkills({ task }: { task: Task }) {
  switch (task.skillGenerationStatus) {
    case 'pending':
      return <Typography.Text type="secondary">Waiting for skills</Typography.Text>;
    case 'processing':
      return <Typography.Text type="secondary">Identifying skills…</Typography.Text>;
    case 'failed':
      return (
        <Typography.Text type="warning">
          <WarningOutlined aria-hidden /> Skills could not be identified
        </Typography.Text>
      );
    default:
      return task.skills.length > 0 ? (
        <Typography.Text>{task.skills.map(({ name }) => name).join(', ')}</Typography.Text>
      ) : (
        <Typography.Text type="secondary">No required skills</Typography.Text>
      );
  }
}

export function TaskTable({ tasks, developers }: TaskTableProps) {
  const { edits, save } = useUpdateTask();
  type TaskRow = Task & { children?: TaskRow[]; parentStatus?: Task['status'] };
  const columns: TableColumnsType<TaskRow> = [
    {
      title: 'Task Title',
      dataIndex: 'title',
      rowScope: 'row',
      width: '40%',
      render: (_, task) => {
        const edit = edits[task.id];
        return (
          <Flex vertical gap="small">
            <Typography.Text strong>{task.title}</Typography.Text>
            {edit?.pending && (
              <Typography.Text type="secondary" role="status">
                Saving…
              </Typography.Text>
            )}
            {edit?.error && <Alert type="error" title={edit.error} showIcon />}
          </Flex>
        );
      },
    },
    {
      title: 'Skills',
      dataIndex: 'skills',
      width: '20%',
      render: (_, task) => <TaskSkills task={task} />,
    },
    {
      title: 'Status',
      dataIndex: 'status',
      width: '20%',
      render: (_, task) => (
        <TaskStatusSelect
          task={task}
          {...(task.parentStatus ? { parentStatus: task.parentStatus } : {})}
          saving={edits[task.id]?.pending ?? false}
          onChange={(status) => void save(task.id, { status })}
        />
      ),
    },
    {
      title: 'Assignee',
      dataIndex: 'developerId',
      width: '20%',
      render: (_, task) => (
        <TaskAssigneeSelect
          task={task}
          saving={edits[task.id]?.pending ?? false}
          developers={developers}
          onChange={(developerId) => void save(task.id, { developerId })}
        />
      ),
    },
  ];

  function toRow(task: Task, parentStatus?: Task['status']): TaskRow {
    return {
      ...task,
      ...(parentStatus ? { parentStatus } : {}),
      ...(task.subtasks?.length
        ? { children: task.subtasks.map((subtask) => toRow(subtask, task.status)) }
        : {}),
    };
  }
  const rows = tasks.map((task) => toRow(task));

  return (
    <Flex role="region" aria-label="Task list" tabIndex={0} style={{ overflowX: 'auto' }}>
      <Table<TaskRow>
        aria-label="Tasks"
        rowKey="id"
        columns={columns}
        dataSource={rows}
        pagination={false}
        expandable={{ defaultExpandAllRows: true }}
        tableLayout="fixed"
        style={{ minWidth: '40rem', width: '100%' }}
        styles={{ body: { cell: { overflowWrap: 'anywhere' } } }}
      />
    </Flex>
  );
}
