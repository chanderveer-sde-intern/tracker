import { Router } from 'express';
import type { Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../db';
import { HttpError } from '../errors';
import { pathParam } from '../utils/params';
import { requireAdmin } from '../middleware/auth';
import { deleteSessions } from '../services/deletion';
import { authorizeProject } from '../services/projectAuth';
import { normalizeRrwebEvents } from '../services/replay';
import type { RrwebEvent } from '../services/replay';
import { ensureSession } from '../services/sessionService';
import { toSessionSummary } from '../services/sessionView';

export const sessionsRouter = Router();

const projectInclude = { project: { select: { name: true } } } as const;

// ---------------------------------------------------------------------------
// PUBLIC routes (called by the SDK, protected by projectKey + origin allowlist)
// ---------------------------------------------------------------------------

const createSchema = z.object({
  projectKey: z.string().min(1).max(100),
  sessionId: z.string().min(8).max(100),
  url: z.string().max(2048).optional(),
  userAgent: z.string().max(512).optional(),
});

sessionsRouter.post('/', async (req, res) => {
  const { projectKey, sessionId, url, userAgent } = createSchema.parse(req.body);
  const project = await authorizeProject(projectKey, req.get('origin'));
  const session = await ensureSession(project.id, sessionId, { entryUrl: url, userAgent });
  res.status(201).json(session);
});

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

// ---------------------------------------------------------------------------
// ADMIN routes (dashboard only, JWT required)
// ---------------------------------------------------------------------------

const listQuery = z.object({
  projectId: z.string().uuid().optional(),
  from: z.coerce.date().optional(), // ISO date-time, inclusive
  to: z.coerce.date().optional(), // ISO date-time, inclusive
  limit: z.coerce.number().int().min(1).max(200).default(25),
  cursor: z.string().optional(),
});

// GET /sessions?projectId=&from=&to=&limit=&cursor=
sessionsRouter.get('/', requireAdmin, async (req, res) => {
  const { projectId, from, to, limit, cursor } = listQuery.parse(req.query);

  const where: Prisma.SessionWhereInput = {
    ...(projectId ? { projectId } : {}),
    ...(from || to
      ? { startedAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } }
      : {}),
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

  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const now = Date.now();
  res.json({
    data: page.map((s) => toSessionSummary(s, now)),
    nextCursor: hasMore ? page[page.length - 1].id : null,
    total,
  });
});

const REPLAY_CHUNK = 2000;
const MAX_REPLAY_EVENTS = 100_000;

// GET /sessions/:id/replay  (raw rrweb events in playback order)
sessionsRouter.get('/:id/replay', requireAdmin, async (req, res) => {
  const session = await prisma.session.findUnique({
    where: { id: pathParam(req.params.id) },
    select: { id: true },
  });
  if (!session) throw new HttpError(404, 'Session not found');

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

const KNOWN_TYPES = ['rrweb', 'click', 'scroll', 'navigation'];
const eventsQuery = z.object({
  limit: z.coerce.number().int().min(1).max(2000).default(500),
  cursor: z.string().optional(),
  types: z.string().optional(), // comma separated, e.g. "navigation,click"
});

// GET /sessions/:id/events?types=&limit=&cursor=
sessionsRouter.get('/:id/events', requireAdmin, async (req, res) => {
  const { limit, cursor, types } = eventsQuery.parse(req.query);
  const typeList = (types ?? '').split(',').filter((t) => KNOWN_TYPES.includes(t));

  const session = await prisma.session.findUnique({
    where: { id: pathParam(req.params.id) },
    select: { id: true },
  });
  if (!session) throw new HttpError(404, 'Session not found');

  const rows = await prisma.event.findMany({
    where: { sessionId: session.id, ...(typeList.length ? { type: { in: typeList } } : {}) },
    orderBy: [{ timestamp: 'asc' }, { seq: 'asc' }],
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    select: { id: true, type: true, data: true, timestamp: true },
  });

  const hasMore = rows.length > limit;
  const data = hasMore ? rows.slice(0, limit) : rows;
  res.json({ data, nextCursor: hasMore ? data[data.length - 1].id : null });
});

// GET /sessions/:id/screenshots  (metadata only; images come from /screenshots/:id/image)
sessionsRouter.get('/:id/screenshots', requireAdmin, async (req, res) => {
  const session = await prisma.session.findUnique({
    where: { id: pathParam(req.params.id) },
    select: { id: true },
  });
  if (!session) throw new HttpError(404, 'Session not found');

  const shots = await prisma.screenshot.findMany({
    where: { sessionId: session.id },
    orderBy: { capturedAt: 'asc' },
    select: {
      id: true,
      url: true,
      label: true,
      mimeType: true,
      sizeBytes: true,
      width: true,
      height: true,
      capturedAt: true,
    },
  });
  res.json(shots);
});

// GET /sessions/:id
sessionsRouter.get('/:id', requireAdmin, async (req, res) => {
  const session = await prisma.session.findUnique({
    where: { id: pathParam(req.params.id) },
    include: projectInclude,
  });
  if (!session) throw new HttpError(404, 'Session not found');
  res.json(toSessionSummary(session));
});

// DELETE /sessions/:id  (removes the session, its events and its screenshot files)
sessionsRouter.delete('/:id', requireAdmin, async (req, res) => {
  const session = await prisma.session.findUnique({
    where: { id: pathParam(req.params.id) },
    select: { id: true },
  });
  if (!session) throw new HttpError(404, 'Session not found');

  const result = await deleteSessions([session.id]);
  req.log.info({ sessionId: session.id, ...result }, 'session deleted');
  res.json(result);
});
