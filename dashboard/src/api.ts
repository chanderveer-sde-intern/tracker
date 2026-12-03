export const API = import.meta.env.VITE_API_URL ?? 'http://localhost:4000';

export interface Project {
  id: string;
  name: string;
  projectKey: string;
  allowedOrigins: string[];
  createdAt: string;
  _count?: { sessions: number };
}

export interface SessionSummary {
  id: string;
  projectId: string;
  projectName: string;
  startedAt: string;
  durationMs: number;
  status: 'active' | 'ended';
  pageCount: number;
  eventCount: number;
  entryUrl: string | null;
  userAgent: string | null;
  browser: string;
  os: string;
  device: 'desktop' | 'mobile' | 'tablet' | 'unknown';
}

export interface SessionList {
  data: SessionSummary[];
  nextCursor: string | null;
  total: number;
}

export interface TimelineEvent {
  id: string;
  type: 'rrweb' | 'click' | 'scroll' | 'navigation';
  data: Record<string, unknown>;
  timestamp: string;
}

export interface EventPage {
  data: TimelineEvent[];
  nextCursor: string | null;
}

export interface ReplayResponse {
  events: unknown[];
  meta: {
    eventCount: number;
    hasFullSnapshot: boolean;
    droppedBeforeSnapshot: number;
    truncated: boolean;
    firstTimestamp: number | null;
    lastTimestamp: number | null;
  };
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    // Only set when there is a body, so plain GETs stay simple requests (no CORS preflight)
    headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
  });
  if (!res.ok) {
    let message = res.statusText;
    try {
      const body = await res.json();
      if (body?.error) message = body.error;
    } catch {
      /* keep statusText */
    }
    throw new Error(`${res.status}: ${message}`);
  }
  return res.json() as Promise<T>;
}

function qs(params: Record<string, string | number | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

export const getProjects = () => request<Project[]>('/projects');

export const createProject = (name: string, allowedOrigins: string[]) =>
  request<Project>('/projects', {
    method: 'POST',
    body: JSON.stringify({ name, ...(allowedOrigins.length ? { allowedOrigins } : {}) }),
  });

export const listSessions = (p: {
  projectId?: string;
  from?: string;
  to?: string;
  cursor?: string;
  limit?: number;
}) => request<SessionList>(`/sessions${qs(p)}`);

export const getSession = (id: string) => request<SessionSummary>(`/sessions/${id}`);

export const getEvents = (id: string, p: { types?: string; limit?: number; cursor?: string }) =>
  request<EventPage>(`/sessions/${id}/events${qs(p)}`);

export const getReplay = (id: string) => request<ReplayResponse>(`/sessions/${id}/replay`);

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
