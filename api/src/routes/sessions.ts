import { Router } from 'express';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../db';
import { HttpError } from '../errors';
import { authorizeProject } from '../services/projectAuth';
import { ensureSession } from '../services/sessionService';

export const sessionsRouter = Router();

const createSchema = z.object({
  projectKey: z.string().min(1).max(100),
  sessionId: z.string().min(8).max(100),
  url: z.string().max(2048).optional(),
  userAgent: z.string().max(512).optional(),
});

// Called by the SDK on init. Idempotent.
sessionsRouter.post('/', async (req, res) => {
  const { projectKey, sessionId, url, userAgent } = createSchema.parse(req.body);
  const project = await authorizeProject(projectKey, req.get('origin'));
  const session = await ensureSession(project.id, sessionId, { entryUrl: url, userAgent });
  res.status(201).json(session);
});

const listQuery = z.object({
  projectId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().optional(),
});

// GET /sessions?projectId=&limit=&cursor=
sessionsRouter.get('/', async (req, res) => {
  const { projectId, limit, cursor } = listQuery.parse(req.query);

  const rows = await prisma.session.findMany({
    where: projectId ? { projectId } : undefined,
    orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    include: { _count: { select: { events: true } } },
  });

  const hasMore = rows.length > limit;
  const data = hasMore ? rows.slice(0, limit) : rows;
  res.json({ data, nextCursor: hasMore ? data[data.length - 1].id : null });
});

const eventsQuery = z.object({
  limit: z.coerce.number().int().min(1).max(2000).default(500),
  cursor: z.string().optional(),
});

// GET /sessions/:id/events?limit=&cursor=  (time ordered, ready for replay)
sessionsRouter.get('/:id/events', async (req, res) => {
  const { limit, cursor } = eventsQuery.parse(req.query);

  const session = await prisma.session.findUnique({
    where: { id: req.params.id },
    select: { id: true },
  });
  if (!session) throw new HttpError(404, 'Session not found');

  const rows = await prisma.event.findMany({
    where: { sessionId: session.id },
    orderBy: [{ timestamp: 'asc' }, { id: 'asc' }],
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    select: { id: true, type: true, data: true, timestamp: true },
  });

  const hasMore = rows.length > limit;
  const data = hasMore ? rows.slice(0, limit) : rows;
  res.json({ data, nextCursor: hasMore ? data[data.length - 1].id : null });
});

const endSchema = z.object({ projectKey: z.string().min(1).max(100) });

async function endSession(req: Request, res: Response) {
  const { projectKey } = endSchema.parse(req.body);
  const project = await authorizeProject(projectKey, req.get('origin'));

  const session = await prisma.session.findUnique({ where: { id: req.params.id } });
  if (!session) throw new HttpError(404, 'Session not found');
  if (session.projectId !== project.id) {
    throw new HttpError(403, 'Session does not belong to this project');
  }

  const updated = await prisma.session.update({
    where: { id: session.id },
    data: { endedAt: new Date() },
  });
  res.json({ id: updated.id, endedAt: updated.endedAt });
}

sessionsRouter.patch('/:id/end', endSession);
// navigator.sendBeacon can only POST, so the SDK uses this alias when the page unloads
sessionsRouter.post('/:id/end', endSession);
