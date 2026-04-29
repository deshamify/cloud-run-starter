import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('../src/clients/exampleClient.js', () => ({
  createExampleClient: () => ({
    randomFact: vi.fn().mockResolvedValue({
      fact: 'Cats have five toes on their front paws.',
      length: 39,
    }),
  }),
}));

describe('GET /api/hello', () => {
  let app: import('express').Express;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.LOG_LEVEL = 'fatal';
    process.env.API_KEYS = 'test-key';
    const { createApp } = await import('../src/app.js');
    app = createApp();
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it('returns a greeting using the name query param', async () => {
    const response = await request(app)
      .get('/api/hello?name=Sitar')
      .set('Authorization', 'Bearer test-key');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      greeting: 'Hello, Sitar!',
      fact: 'Cats have five toes on their front paws.',
    });
  });

  it('falls back to "world" when name is omitted', async () => {
    const response = await request(app)
      .get('/api/hello')
      .set('Authorization', 'Bearer test-key');

    expect(response.status).toBe(200);
    expect(response.body.greeting).toBe('Hello, world!');
  });

  it('returns 400 when name is too long', async () => {
    const longName = 'a'.repeat(65);

    const response = await request(app)
      .get(`/api/hello?name=${longName}`)
      .set('Authorization', 'Bearer test-key');

    expect(response.status).toBe(400);
    expect(response.body.error.message).toBe('Invalid query parameters');
    expect(response.body.error.requestId).toBeDefined();
  });

  it('returns 200 with status payload at /health', async () => {
    const response = await request(app).get('/health');

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('ok');
    expect(typeof response.body.uptime_s).toBe('number');
  });

  it('returns 404 with structured error for unknown routes', async () => {
    const response = await request(app)
      .get('/api/does-not-exist')
      .set('Authorization', 'Bearer test-key');

    expect(response.status).toBe(404);
    expect(response.body.error.message).toContain('Route not found');
    expect(response.body.error.requestId).toBeDefined();
  });
});
