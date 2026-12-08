import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import compression from 'compression';
import pinoHttp from 'pino-http';
import { randomUUID } from 'crypto';
import { config } from './config';
import { prisma } from './db';
import { logger } from './logger';
import { HttpError } from './errors';
import { corsDelegate } from './middleware/cors';
import { errorHandler } from './middleware/errorHandler';
import { createLimiter } from './middleware/rateLimit';
import { authRouter } from './routes/auth';
import { docsRouter } from './routes/docs';
import { eventsRouter } from './routes/events';
import { projectsRouter } from './routes/projects';
import { screenshotsRouter } from './routes/screenshots';
import { sessionsRouter } from './routes/sessions';

const app = express();
app.disable('x-powered-by');
// Behind a reverse proxy, set TRUST_PROXY=1 so rate limits see the real visitor IP, not the proxy's
if (process.env.TRUST_PROXY) {
  app.set('trust proxy', Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);
}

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

// Basic hardening headers on every response
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

// Two CORS policies: open for SDK ingestion routes, dashboard-only for the admin API
app.use(cors(corsDelegate));

// gzip responses: rrweb replay JSON is very repetitive and shrinks roughly 5-10x
app.use(compression());

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

// text/plain is accepted too: sendBeacon sends it to avoid a CORS preflight on unload.
const bodyTypes = ['application/json', 'text/plain'];

// Ingestion: rate limit first (before parsing), then a bigger body limit just for batches.
app.use(
  '/events',
  createLimiter(Number(process.env.BATCH_RATE_LIMIT ?? 300)),
  express.json({ limit: process.env.BATCH_BODY_LIMIT ?? '10mb', type: bodyTypes }),
  eventsRouter,
);

// Screenshot uploads: limited per IP, but viewing images (GET) is not counted
const screenshotLimiter = createLimiter(Number(process.env.SCREENSHOT_RATE_LIMIT ?? 30));
app.use(
  '/screenshots',
  (req, res, next) => (req.method === 'POST' ? screenshotLimiter(req, res, next) : next()),
  express.json({ limit: config.screenshotBodyLimit, type: bodyTypes }),
  screenshotsRouter,
);

// Everything else: small bodies only
app.use(createLimiter(Number(process.env.RATE_LIMIT ?? 600)));
app.use(express.json({ limit: '100kb', type: bodyTypes }));
app.use('/auth', authRouter);
app.use('/projects', projectsRouter);
app.use('/sessions', sessionsRouter);
app.use(docsRouter); // /docs (Swagger UI) and /openapi.yaml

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
