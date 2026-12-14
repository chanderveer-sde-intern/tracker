import { Router } from 'express';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../db';
import { HttpError } from '../errors';
<<<<<<< Updated upstream
=======
import { pathParam } from '../utils/params';
import { requireActiveAuth } from '../middleware/auth';
import type { AuthPrincipal } from '../middleware/auth';
import { deleteSessions } from '../services/deletion';
>>>>>>> Stashed changes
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

<<<<<<< Updated upstream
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
=======
const endSchema = z.object({ projectKey: z.string().min(1).max(100) });

async function endSession(req: Request, res: Response) {
  const { projectKey } = endSchema.parse(req.body);
  const project = await authorizeProject(projectKey, req.get('origin'));

  const session = await prisma.session.findUnique({ where: { id: pathParam(req.params.id) } });
  if (!session) throw new HttpError(404, 'Session not found');
  if (session.projectId !== project.id) {
    throw new HttpError(403, 'Session does not belong to this project');
  }

  // endedAt and updatedAt share one instant: that is how the dashboard tells
  // "left" apart from "came back and kept going" (see sessionView.ts)
  const now = new Date();
  await prisma.session.update({ where: { id: session.id }, data: { endedAt: now, updatedAt: now } });
  res.json({ id: session.id, endedAt: now });
}

sessionsRouter.patch('/:id/end', endSession);
// navigator.sendBeacon can only POST, so the SDK uses this alias when the page unloads
sessionsRouter.post('/:id/end', endSession);

const identifySchema = z.object({
  projectKey: z.string().min(1).max(100),
  userId: z.string().min(1).max(200),
  traits: z.record(z.unknown()).optional(),
});

sessionsRouter.post('/:id/identify', async (req, res) => {
  const { projectKey, userId, traits } = identifySchema.parse(req.body);
  const project = await authorizeProject(projectKey, req.get('origin'));
  const sessionId = pathParam(req.params.id);
  await ensureSession(project.id, sessionId);

  const updated = await prisma.session.update({
    where: { id: sessionId },
    data: {
      visitorId: userId,
      ...(traits ? { visitorTraits: traits as Prisma.InputJsonObject } : {}),
    },
    select: { id: true, visitorId: true },
  });
  res.json(updated);
});

// ---------------------------------------------------------------------------
// ADMIN routes (dashboard only, JWT required)
// ---------------------------------------------------------------------------

const listQuery = z.object({
  projectId: z.string().uuid().optional(),
  from: z.coerce.date().optional(), // ISO date-time, inclusive
  to: z.coerce.date().optional(), // ISO date-time, inclusive
  search: z.string().max(200).optional(),
  status: z.enum(['active', 'ended']).optional(),
  deleted: z.enum(['true', 'false']).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(25),
  cursor: z.string().optional(),
});

// GET /sessions?projectId=&from=&to=&search=&status=&deleted=&limit=&cursor=
sessionsRouter.get('/', requireActiveAuth, async (req, res) => {
  const { projectId, from, to, search, status, deleted, limit, cursor } = listQuery.parse(
    req.query,
  );
  const auth = res.locals.auth as AuthPrincipal;

  if (deleted === 'true' && auth.role !== 'admin') {
    throw new HttpError(403, 'Admin access required');
  }

  const effectiveProjectId = auth.role === 'user' ? auth.projectId : projectId;
  const deletedFilter =
    auth.role === 'admin' && deleted === 'true' ? { not: null } : null;
  const trimmedSearch = search?.trim();
  const activeCutoff = new Date(Date.now() - 90_000);

  const statusFilter: Prisma.SessionWhereInput =
    status === 'active'
      ? { endedAt: null, updatedAt: { gte: activeCutoff } }
      : status === 'ended'
        ? { OR: [{ endedAt: { not: null } }, { updatedAt: { lt: activeCutoff } }] }
        : {};

  const where: Prisma.SessionWhereInput = {
    ...(effectiveProjectId ? { projectId: effectiveProjectId } : {}),
    deletedByUserAt: deletedFilter,
    ...(from || to
      ? { startedAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } }
      : {}),
    ...(trimmedSearch
      ? {
          OR: [
            { entryUrl: { contains: trimmedSearch, mode: 'insensitive' } },
            { visitorId: { contains: trimmedSearch, mode: 'insensitive' } },
          ],
        }
      : {}),
    ...statusFilter,
  };

  const [rows, total] = await Promise.all([
    prisma.session.findMany({
      where,
      orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: projectInclude,
    }),
    prisma.session.count({ where }),
  ]);
>>>>>>> Stashed changes

  const hasMore = rows.length > limit;
  const data = hasMore ? rows.slice(0, limit) : rows;
  res.json({ data, nextCursor: hasMore ? data[data.length - 1].id : null });
});

<<<<<<< Updated upstream
=======
const REPLAY_CHUNK = 2000;
const MAX_REPLAY_EVENTS = 100_000;

// GET /sessions/:id/replay  (raw rrweb events in playback order)
sessionsRouter.get('/:id/replay', requireActiveAuth, async (req, res) => {
  const auth = res.locals.auth as AuthPrincipal;
  const session = await prisma.session.findUnique({
    where: { id: pathParam(req.params.id) },
    select: { id: true, projectId: true, deletedByUserAt: true },
  });
  if (!session) throw new HttpError(404, 'Session not found');
  if (auth.role === 'user') {
    if (session.projectId !== auth.projectId) throw new HttpError(403, 'Access denied');
    if (session.deletedByUserAt) throw new HttpError(404, 'Session not found');
  }

  const raw: RrwebEvent[] = [];
  let cursor: string | undefined;
  let truncated = false;
  for (;;) {
    const rows = await prisma.event.findMany({
      where: { sessionId: session.id, type: 'rrweb' },
      orderBy: [{ timestamp: 'asc' }, { seq: 'asc' }],
      take: REPLAY_CHUNK,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      select: { id: true, data: true },
    });
    for (const row of rows) raw.push(row.data as unknown as RrwebEvent);
    if (rows.length < REPLAY_CHUNK) break;
    cursor = rows[rows.length - 1].id;
    if (raw.length >= MAX_REPLAY_EVENTS) {
      truncated = true;
      break;
    }
  }

  const { events, hasFullSnapshot, dropped } = normalizeRrwebEvents(raw);
  req.log.info(
    { sessionId: session.id, events: events.length, hasFullSnapshot, dropped, truncated },
    'replay served',
  );
  res.json({
    events,
    meta: {
      eventCount: events.length,
      hasFullSnapshot,
      droppedBeforeSnapshot: dropped,
      truncated,
      firstTimestamp: events[0]?.timestamp ?? null,
      lastTimestamp: events[events.length - 1]?.timestamp ?? null,
    },
  });
});

const KNOWN_TYPES = ['rrweb', 'click', 'scroll', 'navigation', 'error'];
>>>>>>> Stashed changes
const eventsQuery = z.object({
  limit: z.coerce.number().int().min(1).max(2000).default(500),
  cursor: z.string().optional(),
});

<<<<<<< Updated upstream
// GET /sessions/:id/events?limit=&cursor=  (time ordered, ready for replay)
sessionsRouter.get('/:id/events', async (req, res) => {
  const { limit, cursor } = eventsQuery.parse(req.query);

  const session = await prisma.session.findUnique({
    where: { id: req.params.id },
    select: { id: true },
=======
// GET /sessions/:id/events?types=&limit=&cursor=
sessionsRouter.get('/:id/events', requireActiveAuth, async (req, res) => {
  const auth = res.locals.auth as AuthPrincipal;
  const { limit, cursor, types } = eventsQuery.parse(req.query);
  const typeList = (types ?? '').split(',').filter((t) => KNOWN_TYPES.includes(t));

  const session = await prisma.session.findUnique({
    where: { id: pathParam(req.params.id) },
    select: { id: true, projectId: true, deletedByUserAt: true },
>>>>>>> Stashed changes
  });
  if (!session) throw new HttpError(404, 'Session not found');
  if (auth.role === 'user') {
    if (session.projectId !== auth.projectId) throw new HttpError(403, 'Access denied');
    if (session.deletedByUserAt) throw new HttpError(404, 'Session not found');
  }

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

<<<<<<< Updated upstream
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
=======
// GET /sessions/:id
sessionsRouter.get('/:id', requireActiveAuth, async (req, res) => {
  const auth = res.locals.auth as AuthPrincipal;
  const session = await prisma.session.findUnique({
    where: { id: pathParam(req.params.id) },
    include: projectInclude,
  });
  if (!session) throw new HttpError(404, 'Session not found');
  if (auth.role === 'user') {
    if (session.projectId !== auth.projectId) throw new HttpError(403, 'Access denied');
    if (session.deletedByUserAt) throw new HttpError(404, 'Session not found');
  }
  res.json(toSessionSummary(session));
});

// DELETE /sessions/:id  (users soft-delete from their view; admins hard-delete from DB)
sessionsRouter.delete('/:id', requireActiveAuth, async (req, res) => {
  const auth = res.locals.auth as AuthPrincipal;
  const session = await prisma.session.findUnique({
    where: { id: pathParam(req.params.id) },
    select: { id: true, projectId: true, deletedByUserAt: true },
  });
  if (!session) throw new HttpError(404, 'Session not found');

  if (auth.role === 'user') {
    if (session.projectId !== auth.projectId) throw new HttpError(403, 'Access denied');
    if (!session.deletedByUserAt) {
      await prisma.session.update({
        where: { id: session.id },
        data: { deletedByUserAt: new Date() },
      });
    }
    req.log.info({ sessionId: session.id, userId: auth.id }, 'session soft-deleted by user');
    res.json({ softDeleted: true, sessions: 1 });
    return;
  }

  const result = await deleteSessions([session.id]);
  req.log.info({ sessionId: session.id, ...result }, 'session permanently deleted by admin');
  res.json(result);
});
>>>>>>> Stashed changes
