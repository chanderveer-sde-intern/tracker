import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { config } from '../config';
import { prisma } from '../db';
import { HttpError } from '../errors';
import { requireAdmin } from '../middleware/auth';
import { createLimiter } from '../middleware/rateLimit';
import { FAKE_HASH, verifyPassword } from '../services/password';

export const authRouter = Router();

const loginSchema = z.object({
  email: z.string().email().max(200),
  password: z.string().min(1).max(200),
});

// Few attempts per minute per IP: slows down password guessing
authRouter.post('/login', createLimiter(Number(process.env.LOGIN_RATE_LIMIT ?? 10)), async (req, res) => {
  const { email, password } = loginSchema.parse(req.body);
  const admin = await prisma.adminUser.findUnique({ where: { email: email.toLowerCase() } });

  const ok = await verifyPassword(password, admin?.passwordHash ?? FAKE_HASH);
  if (!admin || !ok) {
    req.log.warn({ email }, 'failed login');
    throw new HttpError(401, 'Invalid email or password');
  }

  const token = jwt.sign({ email: admin.email }, config.jwtSecret, {
    subject: admin.id,
    algorithm: 'HS256',
    expiresIn: config.jwtExpiresIn as jwt.SignOptions['expiresIn'],
  });
  req.log.info({ email }, 'login ok');
  res.json({ token, email: admin.email, expiresIn: config.jwtExpiresIn });
});

authRouter.get('/me', requireAdmin, (_req, res) => {
  res.json({ email: res.locals.admin.email });
});
