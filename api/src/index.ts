import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import pinoHttp from 'pino-http';
import { randomUUID } from 'crypto';
import { prisma } from './db';
import { logger } from './logger';
import { HttpError } from './errors';
import { errorHandler } from './middleware/errorHandler';
import { createLimiter } from './middleware/rateLimit';
import { eventsRouter } from './routes/events';
import { projectsRouter } from './routes/projects';
import { sessionsRouter } from './routes/sessions';
import { usersRouter } from './routes/users';

const app = express();
app.disable('x-powered-by');

// Structured request logs (method, url, status, duration, request id). Bodies are never logged.
app.use(
  pinoHttp({
    logger,
    genReqId: (req, res) => {
      const header = req.headers['x-request-id'];
      const id = typeof header === 'string' ? header : randomUUID();
      res.setHeader('x-request-id', id);
      return id;
    },
    customLogLevel: (_req, res, err) =>
      err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
  }),
);

// CORS must stay open because the preflight doesn't say which project is calling.
// The per-project origin allowlist is enforced inside the handlers (projectAuth).
app.use(cors({ origin: true, maxAge: 600 }));

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

// text/plain is accepted too: sendBeacon sends it to avoid a CORS preflight on unload.
const bodyTypes = ['application/json', 'text/plain'];

// Ingestion: rate limit first (before parsing), then a bigger body limit just for batches.
const BATCH_BODY_LIMIT = '2mb';
app.use(
  '/events',
  createLimiter(Number(process.env.BATCH_RATE_LIMIT ?? 300)),
  express.json({ limit: BATCH_BODY_LIMIT, type: bodyTypes }),
  eventsRouter,
);

// Everything else: small bodies only
app.use(createLimiter(Number(process.env.RATE_LIMIT ?? 600)));
app.use(express.json({ limit: '100kb', type: bodyTypes }));
app.use('/projects', projectsRouter);
app.use('/sessions', sessionsRouter);
<<<<<<< Updated upstream
=======
app.use('/users', usersRouter);
app.use(docsRouter); // /docs (Swagger UI) and /openapi.yaml
>>>>>>> Stashed changes

app.use((_req, _res, next) => next(new HttpError(404, 'Not found')));
app.use(errorHandler);

const port = Number(process.env.PORT ?? 4000);
const server = app.listen(port, () => logger.info(`API listening on http://localhost:${port}`));

process.on('unhandledRejection', (reason) => logger.error({ reason }, 'unhandled rejection'));

const shutdown = async () => {
  logger.info('shutting down');
  server.close();
  await prisma.$disconnect();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
