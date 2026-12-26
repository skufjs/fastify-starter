import type { Queue } from 'bullmq';
import { pingDatabase, type Database } from '../database/database.js';

/** Проверки для /health/ready: имя и функция, которая падает, если связи нет. */
export type Checks = Record<string, () => Promise<unknown>>;

export function createChecks(db: Database, queue: Queue): Checks {
  return {
    database: () => pingDatabase(db),
    redis: () => queue.getWaitingCount(),
  };
}

/** Выполняет проверки и не ждёт каждую дольше секунды. */
export async function runChecks(checks: Checks) {
  const details: Record<string, { status: 'up' | 'down' }> = {};

  await Promise.all(
    Object.entries(checks).map(async ([name, check]) => {
      let timer: NodeJS.Timeout | undefined;
      try {
        const timeout = new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('нет ответа')), 1000);
        });
        await Promise.race([check(), timeout]);
        details[name] = { status: 'up' };
      } catch {
        details[name] = { status: 'down' };
      } finally {
        clearTimeout(timer);
      }
    }),
  );

  return { ok: Object.values(details).every(({ status }) => status === 'up'), details };
}
