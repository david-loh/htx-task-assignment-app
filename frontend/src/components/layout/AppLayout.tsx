import { CheckSquareFilled } from '@ant-design/icons';
import { Flex, Layout, Menu, Space, Typography } from 'antd';
import { Link, matchPath, Outlet, useLocation } from 'react-router';
import './AppLayout.css';

const navigation = [
  { path: '/tasks', label: 'Tasks' },
  { path: '/tasks/new', label: 'Create Task' },
];

export function AppLayout() {
  const { pathname } = useLocation();
  const active = navigation.find(({ path }) => matchPath(path, pathname));

  return (
    <Layout style={{ minHeight: '100dvh' }}>
      <Layout.Header style={{ height: 'auto' }}>
        <Flex className="app-container" align="center" justify="space-between" wrap>
          <Space>
            <CheckSquareFilled aria-hidden className="app-icon" />
            <Typography.Text strong>Task Assignment</Typography.Text>
          </Space>
          <nav aria-label="Primary">
            <Menu
              mode="horizontal"
              selectedKeys={active ? [active.path] : []}
              items={navigation.map(({ path, label }) => ({
                key: path,
                label: (
                  <Link to={path} aria-current={active?.path === path ? 'page' : undefined}>
                    {label}
                  </Link>
                ),
              }))}
            />
          </nav>
        </Flex>
      </Layout.Header>
      <Layout.Content className="app-container app-content">
        <Outlet />
      </Layout.Content>
    </Layout>
  );
}
