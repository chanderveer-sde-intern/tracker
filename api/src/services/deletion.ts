import { prisma } from '../db';

// Deletes sessions with everything attached to them: events and batches (database cascade).
export async function deleteSessions(ids: string[]) {
  if (ids.length === 0) return { sessions: 0 };
  const { count } = await prisma.session.deleteMany({ where: { id: { in: ids } } });
  return { sessions: count };
}
