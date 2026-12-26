import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { Env } from '../config/env.js';
import { logger } from '../logger.js';
import * as schema from './schema.js';

// Всё, что зависит от Drizzle, собрано здесь: остальной код вызывает эти функции

/** Подключение к базе. Само соединение откроется при первом запросе. */
export function createDatabase(env: Env) {
  const db = drizzle({
    schema,
    connection: {
      host: env.DB_HOST,
      port: env.DB_PORT,
      database: env.DB_DATABASE,
      user: env.DB_USERNAME,
      password: env.DB_PASSWORD,
    },
  });
  // Без этого обработчика обрыв связи с базой завершил бы процесс
  db.$client.on('error', (error) => logger.error(error, 'Ошибка PostgreSQL'));
  return db;
}

export type Database = ReturnType<typeof createDatabase>;

/** Проверка связи для /health/ready. */
export async function pingDatabase(db: Database) {
  await db.execute(sql`select 1`);
}

/** Закрыть соединения при остановке. */
export async function closeDatabase(db: Database) {
  await db.$client.end();
}
