import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ConfigProvider } from 'antd';
import { useState } from 'react';
import { BrowserRouter } from 'react-router';

export default function App() {
  const [queryClient] = useState(() => new QueryClient());

  return (
    <ConfigProvider>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <main>
            <h1>Task Assignment</h1>
          </main>
        </BrowserRouter>
      </QueryClientProvider>
    </ConfigProvider>
  );
}
