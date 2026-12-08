import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { HttpError } from '../errors';

// Guards every admin route. Expects:  Authorization: Bearer <token>
export function requireAdmin(req: Request, res: Response, next: NextFunction) {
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
  if (typeof payload === 'string') throw new HttpError(401, 'Invalid token');

  res.locals.admin = { id: payload.sub, email: payload.email };
  next();
}
