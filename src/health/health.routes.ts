import type { FastifyPluginAsync } from 'fastify';
import { runChecks, type Checks } from './checks.js';

export const healthRoutes: FastifyPluginAsync<{ checks: Checks }> = async (app, { checks }) => {
  // Процесс жив. Базу и Redis здесь не проверяем: перезапуск их не починит
  app.get('/live', { logLevel: 'warn' }, () => ({ status: 'ok' }));

  // Приложение готово принимать запросы: база и Redis отвечают
  app.get('/ready', { logLevel: 'warn' }, async (_request, reply) => {
    const { ok, details } = await runChecks(checks);
    return reply.code(ok ? 200 : 503).send({ status: ok ? 'ok' : 'error', details });
  });
};
