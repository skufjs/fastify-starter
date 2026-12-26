import { describe, expect, it } from 'vitest';
import { createApp, type AppDeps } from '../src/app.js';

/** Приложение без настоящих базы и Redis: проверки состояния подменяем. */
function testApp(checks: AppDeps['checks'] = {}) {
  return createApp({ db: {} as AppDeps['db'], queue: {} as AppDeps['queue'], checks });
}

const up = () => Promise.resolve();
const down = () => Promise.reject(new Error('нет связи'));

describe('приложение', () => {
  it('отвечает на главной', async () => {
    const app = await testApp();
    const response = await app.inject('/');
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ message: 'Hello World!' });
  });

  it('отвечает 404 на неизвестный адрес', async () => {
    const app = await testApp();
    const response = await app.inject('/nope');
    expect(response.statusCode).toBe(404);
  });

  it('отвечает 400 на неверный JSON', async () => {
    const app = await testApp();
    const response = await app.inject({
      method: 'POST',
      url: '/',
      headers: { 'content-type': 'application/json' },
      payload: '{',
    });
    expect(response.statusCode).toBe(400);
  });

  it('/health/ready: всё отвечает', async () => {
    const app = await testApp({ database: up, redis: up });
    const response = await app.inject('/health/ready');
    expect(response.statusCode).toBe(200);
  });

  it('/health/ready: Redis не отвечает', async () => {
    const app = await testApp({ database: up, redis: down });
    const response = await app.inject('/health/ready');
    expect(response.statusCode).toBe(503);
    expect(response.json().details).toEqual({
      database: { status: 'up' },
      redis: { status: 'down' },
    });
  });
});
