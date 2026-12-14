export const API = import.meta.env.VITE_API_URL ?? 'http://localhost:4000';

export type UserRole = 'admin' | 'user';

export interface AuthSession {
  token: string;
  email: string;
  role: UserRole;
  projectId?: string;
  projectName?: string;
  mustChangePassword?: boolean;
}

export interface Project {
  id: string;
  name: string;
  projectKey: string;
  allowedOrigins: string[];
  createdAt: string;
  _count?: { sessions: number };
}

export interface ProjectUser {
  id: string;
  email: string;
  projectId: string;
  mustChangePassword: boolean;
  createdAt: string;
  project: { id: string; name: string; projectKey: string };
}

export interface SessionSummary {
  id: string;
  projectId: string;
  projectName: string;
  startedAt: string;
  deletedByUserAt?: string | null;
  durationMs: number;
  status: 'active' | 'ended';
  pageCount: number;
  eventCount: number;
  entryUrl: string | null;
  visitorId?: string | null;
  visitorTraits?: Record<string, unknown> | null;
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
  type: 'rrweb' | 'click' | 'scroll' | 'navigation' | 'error';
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

// --- login session (kept for the life of the browser tab) ---------------------------------
const SESSION_KEY = 'tracker.auth';

export const tokenStore = {
  getSession: (): AuthSession | null => {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as AuthSession;
      return parsed?.token ? parsed : null;
    } catch {
      return null;
    }
  },
  get: (): string | null => tokenStore.getSession()?.token ?? null,
  set: (session: AuthSession) => {
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    } catch {
      /* storage blocked */
    }
  },
  clear: () => {
    try {
      sessionStorage.removeItem(SESSION_KEY);
    } catch {
      /* nothing to clear */
    }
  },
};

// AuthContext registers a function here that logs the user out when the API says 401
let onUnauthorized: (() => void) | null = null;
export function setUnauthorizedHandler(fn: (() => void) | null) {
  onUnauthorized = fn;
}

function authHeaders(): Record<string, string> {
  const token = tokenStore.get();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  opts: { handle401?: boolean } = {},
): Promise<T> {
  const headers: Record<string, string> = { ...authHeaders() };
  if (init.body) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${API}${path}`, { ...init, headers });
  if (res.status === 401 && opts.handle401 !== false) onUnauthorized?.();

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

export const login = (email: string, password: string) =>
  request<AuthSession>(
    '/auth/login',
    { method: 'POST', body: JSON.stringify({ email, password }) },
    { handle401: false },
  );

export const changePassword = (currentPassword: string, newPassword: string) =>
  request<AuthSession>(
    '/auth/change-password',
    { method: 'POST', body: JSON.stringify({ currentPassword, newPassword }) },
    { handle401: false },
  );

export const getProjects = () => request<Project[]>('/projects');

export const createProject = (name: string, allowedOrigins: string[]) =>
  request<Project>('/projects', {
    method: 'POST',
    body: JSON.stringify({ name, ...(allowedOrigins.length ? { allowedOrigins } : {}) }),
  });

export const updateProject = (id: string, data: { name?: string; allowedOrigins?: string[] }) =>
  request<Project>(`/projects/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });

export const deleteProject = (id: string) =>
  request<{ deleted: boolean; id: string }>(`/projects/${id}`, { method: 'DELETE' });

export const getUsers = () => request<ProjectUser[]>('/users');

export const createUser = (p: { email: string; password: string; projectId: string }) =>
  request<ProjectUser>('/users', { method: 'POST', body: JSON.stringify(p) });

export const deleteUser = (id: string) =>
  request<{ deleted: boolean; id: string }>(`/users/${id}`, { method: 'DELETE' });

export const listSessions = (p: {
  projectId?: string;
  from?: string;
  to?: string;
  search?: string;
  status?: 'active' | 'ended';
  deleted?: boolean;
  cursor?: string;
  limit?: number;
}) =>
  request<SessionList>(
    `/sessions${qs({
      ...p,
      deleted: p.deleted ? 'true' : undefined,
    })}`,
  );

export const getSession = (id: string) => request<SessionSummary>(`/sessions/${id}`);

export const getEvents = (id: string, p: { types?: string; limit?: number; cursor?: string }) =>
  request<EventPage>(`/sessions/${id}/events${qs(p)}`);

export const getReplay = (id: string) => request<ReplayResponse>(`/sessions/${id}/replay`);

export const deleteSession = (id: string) =>
  request<{ sessions: number; softDeleted?: boolean }>(`/sessions/${id}`, { method: 'DELETE' });

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
