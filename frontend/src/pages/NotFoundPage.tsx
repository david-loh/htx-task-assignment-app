import { Button, Typography } from 'antd';
import { useLinkClickHandler } from 'react-router';

export function NotFoundPage() {
  const goHome = useLinkClickHandler('/');

  return (
    <>
      <Typography.Title>404 Not Found</Typography.Title>
      <Button href="/" onClick={goHome}>
        Back home
      </Button>
    </>
  );
}
