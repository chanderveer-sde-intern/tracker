import { prisma } from '../db';
import { logger } from '../logger';
import { storage } from './storage';

// Deletes sessions with everything attached to them: events, batches, screenshot rows
// (database cascade) and the screenshot files on disk.
export async function deleteSessions(ids: string[]) {
  if (ids.length === 0) return { sessions: 0, files: 0 };

  const shots = await prisma.screenshot.findMany({
    where: { sessionId: { in: ids } },
    select: { storageKey: true },
  });
  const { count } = await prisma.session.deleteMany({ where: { id: { in: ids } } });

  let files = 0;
  for (const shot of shots) {
    try {
      await storage.delete(shot.storageKey);
      files += 1;
    } catch (err) {
      logger.warn({ err, key: shot.storageKey }, 'could not delete screenshot file');
    }
  }
  return { sessions: count, files };
}
