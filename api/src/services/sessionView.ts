import type { Prisma } from '@prisma/client';
import { parseUserAgent } from './userAgent';

export type SessionWithProject = Prisma.SessionGetPayload<{
  include: { project: { select: { name: true } } };
}>;

const ACTIVE_WINDOW_MS = 90_000;

// Shapes a session row for the dashboard: duration, status, page count, device info.
export function toSessionSummary(s: SessionWithProject, now = Date.now()) {
  const client = parseUserAgent(s.userAgent);

  // Both timestamps come from the visitor's clock, so skew between client and server can't distort it
  const durationMs =
    s.firstEventAt && s.lastEventAt
      ? Math.max(0, s.lastEventAt.getTime() - s.firstEventAt.getTime())
      : 0;

  // /end sets endedAt and updatedAt to the same instant. Any later batch moves updatedAt forward,
  // which means the visitor came back and the session is live again.
  const explicitlyEnded = s.endedAt !== null && s.endedAt.getTime() >= s.updatedAt.getTime();
  const status =
    !explicitlyEnded && now - s.updatedAt.getTime() < ACTIVE_WINDOW_MS ? 'active' : 'ended';

  return {
    id: s.id,
    projectId: s.projectId,
    projectName: s.project.name,
    startedAt: s.startedAt,
    deletedByUserAt: s.deletedByUserAt,
    durationMs,
    status,
    pageCount: s.pageCount,
    eventCount: s.eventCount,
    entryUrl: s.entryUrl,
    visitorId: s.visitorId,
    visitorTraits: s.visitorTraits,
    userAgent: s.userAgent,
    browser: client.browser,
    os: client.os,
    device: client.device,
  };
}
