import pino from 'pino';

export const logger = pino({
  level: process.env.LOG_LEVEL ?? 'info',
  base: { service: 'tracker-api' },
  redact: ['req.headers.authorization', 'req.headers.cookie'],
  // Readable logs in development, plain JSON in production
  transport: process.env.NODE_ENV === 'production' ? undefined : { target: 'pino-pretty' },
});
