import axios from 'axios';

import type { ApiError } from '@/types/api';

export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3000/api',
});

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

function isApiError(data: unknown): data is ApiError {
  if (!isRecord(data) || !isRecord(data.error)) return false;
  const { message, details } = data.error;
  return (
    typeof message === 'string' &&
    (details === undefined ||
      (Array.isArray(details) &&
        details.every(
          (item: unknown) =>
            isRecord(item) && typeof item.path === 'string' && typeof item.message === 'string'
        )))
  );
}

function normalizeError(cause: unknown): ApiError {
  if (axios.isAxiosError<unknown>(cause)) {
    if (!cause.response) {
      return {
        error: { message: 'Unable to reach the server. Check your connection and try again.' },
      };
    }
    if (isApiError(cause.response.data)) return cause.response.data;
  }
  return { error: { message: 'Unexpected server response.' } };
}

apiClient.interceptors.response.use(undefined, (cause: unknown) => {
  if (axios.isCancel(cause)) throw cause;
  const { error } = normalizeError(cause);
  throw Object.assign(new Error(error.message, { cause }), { error });
});
