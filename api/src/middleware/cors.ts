import type { CorsOptions, CorsOptionsDelegate, CorsRequest } from 'cors';
import type { Request } from 'express';
import { config } from '../config';

// Routes the SDK calls from other people's websites. Any origin may REACH them;
// which origins are really accepted is decided per project inside the handler (projectAuth).
function isPublicIngestion(method: string, path: string): boolean {
  if (method === 'GET' && path === '/health') return true;
  if (method === 'POST' && ['/sessions', '/events/batch'].includes(path)) return true;
  if ((method === 'POST' || method === 'PATCH') && /^\/sessions\/[^/]+\/end$/.test(path)) return true;
  if (method === 'POST' && /^\/sessions\/[^/]+\/identify$/.test(path)) return true;
  return false;
}

const publicPolicy: CorsOptions = {
  origin: true,
  methods: ['GET', 'POST', 'PATCH'],
  allowedHeaders: ['Content-Type'],
  maxAge: 600,
};

// Everything else is the admin API: only the dashboard's own origin(s) get CORS headers.
export const corsDelegate: CorsOptionsDelegate<CorsRequest> = (req, callback) => {
  const origin = req.headers.origin;
  // For a preflight the real method is in a header; otherwise it is the request method
  const method = (
    req.method === 'OPTIONS'
      ? String(req.headers['access-control-request-method'] ?? '')
      : String(req.method ?? '')
  ).toUpperCase();
  const path = (req as unknown as Request).path ?? '';

  if (isPublicIngestion(method, path)) {
    callback(null, publicPolicy);
    return;
  }

  callback(null, {
    origin: !!origin && config.dashboardOrigins.includes(origin),
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    allowedHeaders: ['Authorization', 'Content-Type'],
    maxAge: 600,
  });
};
