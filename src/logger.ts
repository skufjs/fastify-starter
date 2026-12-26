import { pino, type LoggerOptions } from 'pino';

/** Журнал: в разработке — цветной текст, в production — JSON. */
export const loggerOptions: LoggerOptions = {
  level: process.env.NODE_ENV === 'test' ? 'silent' : 'info',
  // Токены и cookie в журнал не пишем
  redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
  ...(process.env.NODE_ENV === 'development' && {
    transport: { target: 'pino-pretty', options: { ignore: 'pid,hostname' } },
  }),
};

export const logger = pino(loggerOptions);
