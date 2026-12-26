import { Worker, type Job } from 'bullmq';
import { loadEnv } from './config/env.js';
import { closeDatabase, createDatabase } from './database/database.js';
import { logger } from './logger.js';
import { createQueue, QUEUE_NAME, redisConnection } from './queue/queue.js';

// Worker: выполняет задачи из очереди и следит за расписанием. HTTP у него нет
const env = loadEnv();
const db = createDatabase(env);
const queue = createQueue(env);

/** Обработчики задач: имя задачи и функция, которая её выполняет. */
const handlers: Record<string, (job: Job) => Promise<unknown>> = {
  // 'welcome-email': (job) => sendWelcomeEmail(db, job.data),
};

// Расписание, время в UTC. Задача не раздвоится, даже если копий worker несколько
// await queue.upsertJobScheduler('cleanup', { pattern: '0 3 * * *' }, { name: 'cleanup' });

const worker = new Worker(
  QUEUE_NAME,
  async (job) => {
    const handler = handlers[job.name];
    if (!handler) throw new Error(`Нет обработчика для задачи «${job.name}»`);
    return handler(job);
  },
  { connection: redisConnection(env) },
);

// Без этого обработчика обрыв связи с Redis завершил бы процесс
queue.on('error', (error) => logger.error(error, 'Ошибка Redis'));
worker.on('failed', (job, error) =>
  logger.error({ job: job?.name, err: error }, 'Задача не выполнена'),
);
worker.on('error', (error) => logger.error(error, 'Ошибка worker'));

logger.info('Worker запущен');

// По сигналу остановки доделать начатую задачу и закрыть соединения
async function shutdown() {
  logger.info('Worker останавливается');
  await worker.close();
  await queue.close();
  await closeDatabase(db);
}
process.once('SIGTERM', () => void shutdown());
process.once('SIGINT', () => void shutdown());
