import { Queue, type ConnectionOptions } from 'bullmq';
import type { Env } from '../config/env.js';

export const QUEUE_NAME = 'default';

/** Подключение к Redis, общее для приложения и worker. */
export function redisConnection(env: Env): ConnectionOptions {
  return {
    host: env.REDIS_HOST,
    port: env.REDIS_PORT,
    password: env.REDIS_PASSWORD || undefined,
  };
}

/** Очередь: приложение кладёт в неё задачи, worker их выполняет. */
export function createQueue(env: Env) {
  return new Queue(QUEUE_NAME, {
    connection: redisConnection(env),
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: 'exponential', delay: 1000 },
      // Не копим историю в Redis бесконечно
      removeOnComplete: 1000,
      removeOnFail: 5000,
    },
  });
}
