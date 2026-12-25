import { Alert, Button } from 'antd';

interface TaskOptionsAlertProps {
  resource: 'skills' | 'developers';
  error: Error | null;
  retrying: boolean;
  onRetry: () => void;
}

export function TaskOptionsAlert({ resource, error, retrying, onRetry }: TaskOptionsAlertProps) {
  if (!error) return null;

  return (
    <Alert
      type="warning"
      showIcon
      title={error.message}
      action={
        <Button size="small" loading={retrying} onClick={onRetry}>
          Retry {resource}
        </Button>
      }
    />
  );
}
