import { Router } from 'express';
import { randomBytes } from 'crypto';
import { z } from 'zod';
import { prisma } from '../db';
import { HttpError } from '../errors';
import { pathParam } from '../utils/params';
import { requireAdmin } from '../middleware/auth';

export const projectsRouter = Router();

projectsRouter.use(requireAdmin);

// Accepts full URLs, stores normalized origins (e.g. "https://app.example.com:8443")
const origins = z
  .array(z.string().url())
  .max(50)
  .transform((list) => [...new Set(list.map((o) => new URL(o).origin))]);

const createSchema = z.object({
  name: z.string().min(1).max(100),
  allowedOrigins: origins.optional(),
});

const updateSchema = z
  .object({
    name: z.string().min(1).max(100).optional(),
    allowedOrigins: origins.optional(),
  })
  .refine((v) => v.name !== undefined || v.allowedOrigins !== undefined, 'Nothing to update');

projectsRouter.post('/', async (req, res) => {
  const body = createSchema.parse(req.body);
  const project = await prisma.project.create({
    data: {
      name: body.name,
      allowedOrigins: body.allowedOrigins ?? [],
      projectKey: `pk_${randomBytes(12).toString('hex')}`,
    },
  });
  res.status(201).json(project);
});

projectsRouter.get('/', async (_req, res) => {
  const projects = await prisma.project.findMany({ orderBy: { createdAt: 'desc' } });
  res.json(projects);
});

projectsRouter.patch('/:id', async (req, res) => {
  const body = updateSchema.parse(req.body);
  const existing = await prisma.project.findUnique({ where: { id: req.params.id } });
  if (!existing) throw new HttpError(404, 'Project not found');
  const project = await prisma.project.update({ where: { id: existing.id }, data: body });
  res.json(project);
});

projectsRouter.delete('/:id', async (req, res) => {
  const id = pathParam(req.params.id);
  const existing = await prisma.project.findUnique({ where: { id }, select: { id: true } });
  if (!existing) throw new HttpError(404, 'Project not found');
  await prisma.project.delete({ where: { id } });
  req.log.info({ projectId: id }, 'project deleted');
  res.json({ deleted: true, id });
});
