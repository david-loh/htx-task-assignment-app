import { Alert, Button } from 'antd';

interface TaskCatalogAlertProps {
  catalog: 'skills' | 'developers';
  error: Error | null;
  retrying: boolean;
  onRetry: () => void;
}

export function TaskCatalogAlert({ catalog, error, retrying, onRetry }: TaskCatalogAlertProps) {
  if (!error) return null;

  return (
    <Alert
      type="warning"
      showIcon
      title={error.message}
      action={
        <Button size="small" loading={retrying} onClick={onRetry}>
          Retry {catalog}
        </Button>
      }
    />
  );
}
