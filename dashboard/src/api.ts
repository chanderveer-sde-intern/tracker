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

export interface ScreenshotItem {
  id: string;
  url: string;
  label: string | null;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
  capturedAt: string;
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

// --- login token (kept for the life of the browser tab) ---------------------------------
const TOKEN_KEY = 'tracker.token';
const EMAIL_KEY = 'tracker.email';

export const tokenStore = {
  get: (): string | null => {
    try {
      return sessionStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  email: (): string | null => {
    try {
      return sessionStorage.getItem(EMAIL_KEY);
    } catch {
      return null;
    }
  },
  set: (token: string, email: string) => {
    try {
      sessionStorage.setItem(TOKEN_KEY, token);
      sessionStorage.setItem(EMAIL_KEY, email);
    } catch {
      /* storage blocked: the login just won't survive a reload */
    }
  },
  clear: () => {
    try {
      sessionStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(EMAIL_KEY);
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
  request<{ token: string; email: string }>(
    '/auth/login',
    { method: 'POST', body: JSON.stringify({ email, password }) },
    { handle401: false }, // a wrong password is not "session expired"
  );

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

export const getScreenshots = (id: string) => request<ScreenshotItem[]>(`/sessions/${id}/screenshots`);

export const deleteSession = (id: string) =>
  request<{ sessions: number; files: number }>(`/sessions/${id}`, { method: 'DELETE' });

// <img src> cannot send the Authorization header, so images are fetched as blobs
export async function fetchScreenshotBlob(id: string): Promise<Blob> {
  const res = await fetch(`${API}/screenshots/${id}/image`, { headers: authHeaders() });
  if (res.status === 401) onUnauthorized?.();
  if (!res.ok) throw new Error(`${res.status}: could not load image`);
  return res.blob();
}

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
