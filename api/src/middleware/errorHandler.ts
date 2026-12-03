import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { HttpError } from '../errors';

// Every error in the app ends up here: one place decides status code, body and log level.
export function errorHandler(err: unknown, req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) {
    next(err);
    return;
  }

  if (err instanceof ZodError) {
    req.log.warn({ issues: err.issues.length }, 'validation failed');
    res.status(400).json({ error: 'Validation failed', details: err.flatten() });
    return;
  }

  if (err instanceof HttpError) {
    req.log.warn({ status: err.status, reason: err.message }, 'request rejected');
    res.status(err.status).json({ error: err.message, details: err.details });
    return;
  }

  // Errors thrown by body-parser (express.json)
  const parserType = (err as { type?: string } | null)?.type;
  if (parserType === 'entity.too.large') {
    req.log.warn('payload too large');
    res.status(413).json({ error: 'Payload too large' });
    return;
  }
  if (parserType === 'entity.parse.failed') {
    req.log.warn('invalid JSON body');
    res.status(400).json({ error: 'Invalid JSON body' });
    return;
  }

  req.log.error({ err }, 'unhandled error');
  res.status(500).json({ error: 'Internal server error' });
}
