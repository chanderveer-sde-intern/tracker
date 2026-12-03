import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../db';
import { authorizeProject } from '../services/projectAuth';
import { ensureSession } from '../services/sessionService';

export const eventsRouter = Router();

const eventSchema = z.object({
  type: z.enum(['rrweb', 'click', 'scroll', 'navigation']),
  timestamp: z.number().positive(), // epoch milliseconds
  data: z.record(z.unknown()),
});

const batchSchema = z.object({
  batchId: z.string().uuid(),
  projectKey: z.string().min(1).max(100),
  sessionId: z.string().min(8).max(100),
  events: z.array(eventSchema).min(1).max(1000),
});

// POST /events/batch
// Idempotent: the same batchId can be sent any number of times, it is stored once.
eventsRouter.post('/batch', async (req, res) => {
  const batch = batchSchema.parse(req.body);

  const project = await authorizeProject(batch.projectKey, req.get('origin'));
  await ensureSession(project.id, batch.sessionId);

  const timestamps = batch.events.map((e) => e.timestamp);
  const firstTs = new Date(Math.min(...timestamps));
  const lastTs = new Date(Math.max(...timestamps));
  const pages = batch.events.filter((e) => e.type === 'navigation').length;

  try {
    // All-or-nothing: if the batch row already exists, nothing below is applied twice
    await prisma.$transaction([
      prisma.eventBatch.create({
        data: { id: batch.batchId, sessionId: batch.sessionId, eventCount: batch.events.length },
      }),
      prisma.event.createMany({
        data: batch.events.map((e) => ({
          sessionId: batch.sessionId,
          batchId: batch.batchId,
          type: e.type,
          data: e.data as Prisma.InputJsonObject,
          timestamp: new Date(e.timestamp),
        })),
      }),
      // Keep the session summary current (batches may arrive out of order, so only widen the range)
      prisma.session.updateMany({
        where: {
          id: batch.sessionId,
          OR: [{ firstEventAt: null }, { firstEventAt: { gt: firstTs } }],
        },
        data: { firstEventAt: firstTs },
      }),
      prisma.session.updateMany({
        where: {
          id: batch.sessionId,
          OR: [{ lastEventAt: null }, { lastEventAt: { lt: lastTs } }],
        },
        data: { lastEventAt: lastTs },
      }),
      prisma.session.update({
        where: { id: batch.sessionId },
        data: { eventCount: { increment: batch.events.length }, pageCount: { increment: pages } },
      }),
    ]);
  } catch (err) {
    // Unique violation on event_batches.id => this batch was already stored
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      req.log.info({ batchId: batch.batchId }, 'duplicate batch ignored');
      res.status(200).json({ status: 'duplicate', batchId: batch.batchId });
      return;
    }
    throw err;
  }

  req.log.info(
    { batchId: batch.batchId, sessionId: batch.sessionId, events: batch.events.length },
    'batch stored',
  );
  res.status(201).json({ status: 'accepted', batchId: batch.batchId, received: batch.events.length });
});
