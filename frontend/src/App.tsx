import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App as AntApp, ConfigProvider } from 'antd';
import { useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';

import { AppLayout } from '@/components/layout/AppLayout';
import { CreateTaskPage } from '@/pages/CreateTaskPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { TaskListPage } from '@/pages/TaskListPage';
import { themeConfig } from '@/theme/themeConfig';

export default function App() {
  const [queryClient] = useState(() => new QueryClient());

  return (
    <ConfigProvider theme={themeConfig}>
      <AntApp>
        <QueryClientProvider client={queryClient}>
          <BrowserRouter>
            <Routes>
              <Route element={<AppLayout />}>
                <Route index element={<Navigate to="/tasks" replace />} />
                <Route path="tasks" element={<TaskListPage />} />
                <Route path="tasks/new" element={<CreateTaskPage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Route>
            </Routes>
          </BrowserRouter>
        </QueryClientProvider>
      </AntApp>
    </ConfigProvider>
  );
}
