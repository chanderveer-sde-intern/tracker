import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { HttpError } from '../errors';

export type AuthPrincipal =
  | { role: 'admin'; id: string; email: string }
  | { role: 'user'; id: string; email: string; projectId: string; mustChangePassword: boolean };

function verifyToken(req: Request): AuthPrincipal {
  const [scheme, token] = (req.get('authorization') ?? '').split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !token) {
    throw new HttpError(401, 'Login required');
  }

  let payload: string | jwt.JwtPayload;
  try {
    // Pin the algorithm so a forged "alg: none" token is never accepted
    payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    throw new HttpError(401, 'Session expired, please log in again');
  }
  if (typeof payload === 'string' || !payload.sub || typeof payload.email !== 'string') {
    throw new HttpError(401, 'Invalid token');
  }

  if (payload.role === 'user') {
    if (typeof payload.projectId !== 'string') throw new HttpError(401, 'Invalid token');
    return {
      role: 'user',
      id: payload.sub,
      email: payload.email,
      projectId: payload.projectId,
      mustChangePassword: Boolean(payload.mustChangePassword),
    };
  }

  return { role: 'admin', id: payload.sub, email: payload.email };
}

// Allows any logged-in admin or project user (including first-time users on /auth/change-password)
export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const principal = verifyToken(req);
  res.locals.auth = principal;
  if (principal.role === 'admin') {
    res.locals.admin = { id: principal.id, email: principal.email };
  }
  next();
}

// Blocks project users who have not yet changed their initial password
export function requireActiveAuth(req: Request, res: Response, next: NextFunction) {
  requireAuth(req, res, () => {
    const auth = res.locals.auth as AuthPrincipal;
    if (auth.role === 'user' && auth.mustChangePassword) {
      next(new HttpError(403, 'Password change required before accessing dashboard'));
      return;
    }
    next();
  });
}

// Guards admin-only routes
export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  requireAuth(req, res, () => {
    const auth = res.locals.auth as AuthPrincipal;
    if (auth.role !== 'admin') {
      next(new HttpError(403, 'Admin access required'));
      return;
    }
    next();
  });
}
