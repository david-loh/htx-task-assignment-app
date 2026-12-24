import { StatusCodes } from 'http-status-codes';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';

const app = createApp();

describe('App Shell & Health Check', () => {
  it('GET /api/health returns 200 ok with security headers', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(StatusCodes.OK);
    expect(res.body).toEqual({ status: 'ok' });
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('returns 404 JSON for unknown routes', async () => {
    const res = await request(app).get('/api/non-existent-route');

    expect(res.status).toBe(StatusCodes.NOT_FOUND);
    expect(res.body).toEqual({
      error: {
        message: 'Route not found: GET /api/non-existent-route',
      },
    });
  });
});
