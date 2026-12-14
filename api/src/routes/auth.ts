import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { config } from '../config';
import { prisma } from '../db';
import { HttpError } from '../errors';
import { requireAuth } from '../middleware/auth';
import type { AuthPrincipal } from '../middleware/auth';
import { createLimiter } from '../middleware/rateLimit';
import { FAKE_HASH, hashPassword, verifyPassword } from '../services/password';

export const authRouter = Router();

const loginSchema = z.object({
  email: z.string().email().max(200),
  password: z.string().min(1).max(200),
});

function signToken(payload: Record<string, unknown>, subject: string) {
  return jwt.sign(payload, config.jwtSecret, {
    subject,
    algorithm: 'HS256',
    expiresIn: config.jwtExpiresIn as jwt.SignOptions['expiresIn'],
  });
}

// Few attempts per minute per IP: slows down password guessing
authRouter.post('/login', createLimiter(Number(process.env.LOGIN_RATE_LIMIT ?? 10)), async (req, res) => {
  const { email, password } = loginSchema.parse(req.body);
  const normalizedEmail = email.toLowerCase();

  const admin = await prisma.adminUser.findUnique({ where: { email: normalizedEmail } });
  if (admin) {
    const ok = await verifyPassword(password, admin.passwordHash);
    if (!ok) {
      req.log.warn({ email: normalizedEmail }, 'failed login');
      throw new HttpError(401, 'Invalid email or password');
    }
    const token = signToken({ email: admin.email, role: 'admin' }, admin.id);
    req.log.info({ email: normalizedEmail, role: 'admin' }, 'login ok');
    res.json({ token, email: admin.email, role: 'admin', expiresIn: config.jwtExpiresIn });
    return;
  }

  const user = await prisma.projectUser.findUnique({
    where: { email: normalizedEmail },
    include: { project: { select: { name: true } } },
  });
  const ok = await verifyPassword(password, user?.passwordHash ?? FAKE_HASH);
  if (!user || !ok) {
    req.log.warn({ email: normalizedEmail }, 'failed login');
    throw new HttpError(401, 'Invalid email or password');
  }

  const token = signToken(
    {
      email: user.email,
      role: 'user',
      projectId: user.projectId,
      mustChangePassword: user.mustChangePassword,
    },
    user.id,
  );
  req.log.info({ email: normalizedEmail, role: 'user', projectId: user.projectId }, 'login ok');
  res.json({
    token,
    email: user.email,
    role: 'user',
    projectId: user.projectId,
    projectName: user.project.name,
    mustChangePassword: user.mustChangePassword,
    expiresIn: config.jwtExpiresIn,
  });
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(8, 'New password must be at least 8 characters').max(200),
});

authRouter.post('/change-password', requireAuth, async (req, res) => {
  const { currentPassword, newPassword } = changePasswordSchema.parse(req.body);
  if (currentPassword === newPassword) {
    throw new HttpError(400, 'New password must be different from current password');
  }

  const auth = res.locals.auth as AuthPrincipal;
  if (auth.role === 'admin') {
    const admin = await prisma.adminUser.findUnique({ where: { id: auth.id } });
    if (!admin || !(await verifyPassword(currentPassword, admin.passwordHash))) {
      throw new HttpError(401, 'Current password is incorrect');
    }
    const passwordHash = await hashPassword(newPassword);
    await prisma.adminUser.update({ where: { id: admin.id }, data: { passwordHash } });
    const token = signToken({ email: admin.email, role: 'admin' }, admin.id);
    res.json({ token, email: admin.email, role: 'admin', expiresIn: config.jwtExpiresIn });
    return;
  }

  const user = await prisma.projectUser.findUnique({
    where: { id: auth.id },
    include: { project: { select: { name: true } } },
  });
  if (!user || !(await verifyPassword(currentPassword, user.passwordHash))) {
    throw new HttpError(401, 'Current password is incorrect');
  }

  const passwordHash = await hashPassword(newPassword);
  await prisma.projectUser.update({
    where: { id: user.id },
    data: { passwordHash, mustChangePassword: false },
  });

  const token = signToken(
    {
      email: user.email,
      role: 'user',
      projectId: user.projectId,
      mustChangePassword: false,
    },
    user.id,
  );
  req.log.info({ userId: user.id }, 'password changed');
  res.json({
    token,
    email: user.email,
    role: 'user',
    projectId: user.projectId,
    projectName: user.project.name,
    mustChangePassword: false,
    expiresIn: config.jwtExpiresIn,
  });
});

authRouter.get('/me', requireAuth, (_req, res) => {
  res.json(res.locals.auth);
});
