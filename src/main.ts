import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import { closeDatabase, createDatabase } from './database/database.js';
import { createChecks } from './health/checks.js';
import { logger } from './logger.js';
import { createQueue } from './queue/queue.js';

// Приложение: отвечает на HTTP-запросы и кладёт задачи в очередь
const env = loadEnv();
const db = createDatabase(env);
const queue = createQueue(env);

// Без этого обработчика обрыв связи с Redis завершил бы процесс
queue.on('error', (error) => logger.error(error, 'Ошибка Redis'));

const app = await createApp({ db, queue, checks: createChecks(db, queue) });
await app.listen({ port: env.PORT, host: '0.0.0.0' });

// По сигналу остановки доделать начатые запросы и закрыть соединения
async function shutdown() {
  logger.info('Приложение останавливается');
  await app.close();
  await queue.close();
  await closeDatabase(db);
}
process.once('SIGTERM', () => void shutdown());
process.once('SIGINT', () => void shutdown());
