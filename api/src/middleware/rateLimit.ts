import rateLimit from 'express-rate-limit';

// Counts requests per client IP in memory (fine for a single API instance).
// Behind a proxy/load balancer, set app.set('trust proxy', ...) so req.ip is the real client.
export function createLimiter(limitPerMinute: number) {
  return rateLimit({
    windowMs: 60_000,
    limit: limitPerMinute,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Too many requests, slow down' },
  });
}
