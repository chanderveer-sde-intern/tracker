import { prisma } from '../db';
import { HttpError } from '../errors';

// Creates the session if it doesn't exist yet, and makes sure it belongs to this project.
export async function ensureSession(
  projectId: string,
  sessionId: string,
  extra: { entryUrl?: string; userAgent?: string } = {},
) {
  const session = await prisma.session.upsert({
    where: { id: sessionId },
    update: {},
    create: { id: sessionId, projectId, ...extra },
  });
  if (session.projectId !== projectId) {
    throw new HttpError(403, 'Session does not belong to this project');
  }
  return session;
}
