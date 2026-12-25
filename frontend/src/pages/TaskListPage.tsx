import { PlusOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Card, Empty, Flex, Spin, Typography } from 'antd';
import { useHref, useLinkClickHandler } from 'react-router';

import { TaskTable } from '@/features/tasks/components/TaskTable';
import { developerListQuery } from '@/features/tasks/taskQueries';
import { useTaskList } from '@/features/tasks/useTaskList';

export function TaskListPage() {
  const tasks = useTaskList();
  const developers = useQuery(developerListQuery);
  const createHref = useHref('/tasks/new');
  const openCreate = useLinkClickHandler<HTMLElement>('/tasks/new');

  return (
    <Flex vertical gap="middle">
      <Flex align="center" justify="space-between" gap="small" wrap>
        <Typography.Title style={{ margin: 0 }}>Tasks</Typography.Title>
        <Button
          type="primary"
          icon={<PlusOutlined aria-hidden />}
          href={createHref}
          onClick={openCreate}
        >
          Create Task
        </Button>
      </Flex>
      {tasks.error && (
        <Alert
          type="error"
          showIcon
          title={tasks.error.message}
          action={
            <Button size="small" loading={tasks.isFetching} onClick={() => void tasks.refetch()}>
              Retry tasks
            </Button>
          }
        />
      )}
      {tasks.isPending && (
        <Card>
          <Flex align="center" justify="center" gap="small" role="status">
            <Spin size="small" /> Loading tasks…
          </Flex>
        </Card>
      )}
      {tasks.data?.length === 0 && (
        <Card>
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No tasks yet" />
        </Card>
      )}
      {tasks.data && tasks.data.length > 0 && (
        <>
          {developers.error && (
            <Alert
              type="warning"
              showIcon
              title={developers.error.message}
              action={
                <Button
                  size="small"
                  loading={developers.isFetching}
                  onClick={() => void developers.refetch()}
                >
                  Retry developers
                </Button>
              }
            />
          )}
          <TaskTable tasks={tasks.data} developers={developers.data} />
        </>
      )}
    </Flex>
  );
}
