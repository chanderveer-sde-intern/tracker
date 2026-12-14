import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db';
import { HttpError } from '../errors';
import { requireAdmin } from '../middleware/auth';
import { hashPassword } from '../services/password';
import { pathParam } from '../utils/params';

export const usersRouter = Router();

usersRouter.use(requireAdmin);

const createSchema = z
  .object({
    email: z.string().email().max(200),
    password: z.string().min(8, 'Password must be at least 8 characters').max(200),
    projectId: z.string().uuid().optional(),
    projectKey: z.string().min(1).max(100).optional(),
  })
  .refine((v) => v.projectId !== undefined || v.projectKey !== undefined, {
    message: 'Either projectId or projectKey is required',
  });

usersRouter.get('/', async (_req, res) => {
  const users = await prisma.projectUser.findMany({
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      email: true,
      projectId: true,
      mustChangePassword: true,
      createdAt: true,
      project: { select: { id: true, name: true, projectKey: true } },
    },
  });
  res.json(users);
});

usersRouter.post('/', async (req, res) => {
  const body = createSchema.parse(req.body);
  const email = body.email.trim().toLowerCase();

  const project = body.projectId
    ? await prisma.project.findUnique({ where: { id: body.projectId } })
    : await prisma.project.findUnique({ where: { projectKey: body.projectKey } });
  if (!project) throw new HttpError(404, 'Project not found');

  const [existingAdmin, existingUser] = await Promise.all([
    prisma.adminUser.findUnique({ where: { email }, select: { id: true } }),
    prisma.projectUser.findUnique({ where: { email }, select: { id: true } }),
  ]);
  if (existingAdmin || existingUser) {
    throw new HttpError(409, 'A user with this email already exists');
  }

  const passwordHash = await hashPassword(body.password);
  const user = await prisma.projectUser.create({
    data: {
      email,
      passwordHash,
      projectId: project.id,
      mustChangePassword: true,
    },
    select: {
      id: true,
      email: true,
      projectId: true,
      mustChangePassword: true,
      createdAt: true,
      project: { select: { id: true, name: true, projectKey: true } },
    },
  });
  res.status(201).json(user);
});

usersRouter.delete('/:id', async (req, res) => {
  const id = pathParam(req.params.id);
  const existing = await prisma.projectUser.findUnique({ where: { id }, select: { id: true } });
  if (!existing) throw new HttpError(404, 'User not found');

  await prisma.projectUser.delete({ where: { id } });
  res.json({ deleted: true, id });
});

