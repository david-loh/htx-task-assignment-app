import { http, HttpResponse } from 'msw/http';
import { afterEach, expect, test, vi } from 'vitest';

import { apiClient } from './client';
import { server } from '@/test/mocks/server';

afterEach(() => {
  vi.unstubAllEnvs();
});

async function loadClient(baseURL: string | undefined) {
  vi.stubEnv('VITE_API_BASE_URL', baseURL);
  vi.resetModules();
  const { apiClient } = await import('./client');
  return apiClient;
}

test('uses VITE_API_BASE_URL as the full API base URL', async () => {
  const client = await loadClient('https://example.test/api');

  expect(client.defaults.baseURL).toBe('https://example.test/api');
});

test('defaults to the local API when VITE_API_BASE_URL is unset', async () => {
  const client = await loadClient(undefined);

  expect(client.defaults.baseURL).toBe('http://localhost:3000/api');
});

const url = new URL('/api/example', window.location.origin).href;

test('rejects with the backend error message', async () => {
  const body = { error: { message: 'Resource not found' } };
  server.use(http.get(url, () => HttpResponse.json(body, { status: 404 })));

  await expect(apiClient.get(url)).rejects.toMatchObject({ message: body.error.message, ...body });
});

test('preserves validation paths and messages', async () => {
  const body = {
    error: {
      message: 'Validation failed',
      details: [{ path: 'items.0.name', message: 'Required' }],
    },
  };
  server.use(http.get(url, () => HttpResponse.json(body, { status: 400 })));

  await expect(apiClient.get(url)).rejects.toMatchObject({ message: body.error.message, ...body });
});

test('normalizes network failures without an HTTP response', async () => {
  server.use(http.get(url, () => HttpResponse.error()));

  await expect(apiClient.get(url)).rejects.toMatchObject({
    error: { message: 'Unable to reach the server. Check your connection and try again.' },
  });
});

test('normalizes unexpected HTTP responses', async () => {
  server.use(http.get(url, () => HttpResponse.text('Bad Gateway', { status: 502 })));

  await expect(apiClient.get(url)).rejects.toMatchObject({
    error: { message: 'Unexpected server response.' },
  });
});

test('rejects malformed validation details as an unexpected response', async () => {
  const body = { error: { message: 'Validation failed', details: [{ path: 0 }] } };
  server.use(http.get(url, () => HttpResponse.json(body, { status: 400 })));

  await expect(apiClient.get(url)).rejects.toMatchObject({
    error: { message: 'Unexpected server response.' },
  });
});
