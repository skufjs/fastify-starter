import helmet from '@fastify/helmet';
import type { Queue } from 'bullmq';
import Fastify from 'fastify';
import {
  hasZodFastifySchemaValidationErrors,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import type { Database } from './database/database.js';
import type { Checks } from './health/checks.js';
import { healthRoutes } from './health/health.routes.js';
import { loggerOptions } from './logger.js';

/** То, что нужно маршрутам: база, очередь, проверки состояния. */
export interface AppDeps {
  db: Database;
  queue: Queue;
  checks: Checks;
}

/** Собирает приложение. Порт здесь не открываем: так его удобно проверять в тестах. */
export async function createApp(deps: AppDeps) {
  const app = Fastify({
    logger: loggerOptions,
    // Перед приложением стоит прокси (Traefik) во внутренней сети Docker: только ему верим,
    // когда он называет адрес клиента и https
    trustProxy: 'uniquelocal',
  }).withTypeProvider<ZodTypeProvider>();

  // Схемы маршрутов пишем на Zod: они проверяют запрос и дают типы
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  app.setNotFoundHandler((_request, reply) => reply.code(404).send({ message: 'Не найдено' }));
  // Все ошибки приходят сюда, в том числе из async-обработчиков
  app.setErrorHandler((error: Error & { statusCode?: number }, request, reply) => {
    if (hasZodFastifySchemaValidationErrors(error)) {
      return reply
        .code(422)
        .send({ message: 'Данные не прошли проверку', errors: error.validation });
    }

    // Ошибки самого Fastify: неверный JSON, слишком большой запрос
    const status = error.statusCode ?? 500;
    if (status < 500) return reply.code(status).send({ message: error.message });

    request.log.error(error);
    return reply.code(500).send({ message: 'Внутренняя ошибка сервера' });
  });

  await app.register(helmet);

  // Маршруты. Аналог routes/api.php в Laravel
  app.get('/', () => ({ message: 'Hello World!' }));
  await app.register(healthRoutes, { prefix: '/health', checks: deps.checks });

  return app;
}
