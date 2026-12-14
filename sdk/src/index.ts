import { record } from 'rrweb';
import { EventQueue } from './queue';
<<<<<<< Updated upstream
=======
import { cleanUrl, resolvePrivacy } from './privacy';
import type { PrivacyOptions } from './privacy';
>>>>>>> Stashed changes
import type { TrackerEvent, TrackerEventType } from './types';
import { generateId } from './util';

export type { TrackerEvent, TrackerEventType } from './types';
<<<<<<< Updated upstream
=======
export type { PrivacyOptions } from './privacy';
>>>>>>> Stashed changes

export interface TrackerOptions {
  projectKey: string;
  endpoint: string;
  enabled?: boolean;
  debug?: boolean;
  batchSize?: number; // events per batch (default 50)
  batchMaxBytes?: number; // bytes per batch (default 200000)
  flushIntervalMs?: number; // max wait before sending (default 5000)
}

export interface TrackerHandle {
  sessionId: string;
  stop: () => void;
  flush: () => Promise<void>;
  getBufferedEvents: () => TrackerEvent[]; // events not yet batched (debugging)
<<<<<<< Updated upstream
=======
  identify: (userId: string, traits?: Record<string, unknown>) => void;
>>>>>>> Stashed changes
}

const STORAGE_KEY = '__tracker_session_id';

function getSessionId(): string {
  try {
    const existing = sessionStorage.getItem(STORAGE_KEY);
    if (existing) return existing;
    const id = generateId();
    sessionStorage.setItem(STORAGE_KEY, id);
    return id;
  } catch {
    return generateId();
  }
}

function describeElement(el: Element | null): string {
  if (!el) return '';
  const parts: string[] = [];
  let node: Element | null = el;
  while (node && parts.length < 4 && node.tagName !== 'BODY') {
    let part = node.tagName.toLowerCase();
    if (node.id) part += `#${node.id}`;
    else if (node.classList.length) part += `.${node.classList[0]}`;
    parts.unshift(part);
    node = node.parentElement;
  }
  return parts.join(' > ');
}

export function initTracker(options: TrackerOptions): TrackerHandle {
  const {
    projectKey,
    endpoint,
    enabled = true,
    debug = false,
    batchSize = 50,
    batchMaxBytes = 200_000,
    flushIntervalMs = 5000,
  } = options;
  const cleanups: Array<() => void> = [];

  const sessionId = getSessionId();

  if (!enabled || typeof window === 'undefined') {
<<<<<<< Updated upstream
    return { sessionId, stop: () => {}, flush: async () => {}, getBufferedEvents: () => [] };
=======
    return {
      sessionId,
      stop: () => {},
      flush: async () => {},
      getBufferedEvents: () => [],
      identify: () => {},
    };
>>>>>>> Stashed changes
  }

  // 1. Register the session. Batches wait for this (success or failure) before sending.
  const ready: Promise<void> = fetch(`${endpoint}/sessions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      projectKey,
      sessionId,
      url: location.href,
      userAgent: navigator.userAgent,
    }),
    keepalive: true,
  }).then(
    () => undefined,
    (err) => {
      if (debug) console.warn('[tracker] session registration failed', err);
    },
  );

  // 2. Batching, outbox, retry and unload delivery all live in the queue
  const queue = new EventQueue({
    endpoint,
    projectKey,
    sessionId,
    maxEvents: batchSize,
    maxBytes: batchMaxBytes,
    flushIntervalMs,
    ready,
    debug,
  });

  const push = (type: TrackerEventType, data: unknown, timestamp = Date.now()) => {
    queue.add({ type, timestamp, data });
    if (debug) console.debug('[tracker]', type, data);
  };

  // 3. rrweb DOM recording
  const stopRecording = record({
    emit: (event) => push('rrweb', event, event.timestamp),
  });
  if (stopRecording) cleanups.push(stopRecording);

  // 4. Clicks
  const onClick = (e: MouseEvent) => {
    push('click', {
      x: e.clientX,
      y: e.clientY,
      pageX: e.pageX,
      pageY: e.pageY,
      target: describeElement(e.target as Element | null),
      url: location.href,
    });
  };
  document.addEventListener('click', onClick, true);
  cleanups.push(() => document.removeEventListener('click', onClick, true));

  // 5. Scroll (throttled)
  let scrollTimer: number | null = null;
  const onScroll = () => {
    if (scrollTimer !== null) return;
    scrollTimer = window.setTimeout(() => {
      scrollTimer = null;
      const doc = document.documentElement;
      const max = doc.scrollHeight - window.innerHeight;
      push('scroll', {
        x: window.scrollX,
        y: window.scrollY,
        depthPct: max > 0 ? Math.round((window.scrollY / max) * 100) : 0,
        url: location.href,
      });
    }, 250);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  cleanups.push(() => window.removeEventListener('scroll', onScroll));

  // 6. Navigation (SPA aware)
  let lastUrl = location.href;
  const onNav = (trigger: string) => {
    if (location.href === lastUrl) return;
    push('navigation', { from: lastUrl, to: location.href, trigger, title: document.title });
    lastUrl = location.href;
  };

  const origPush = history.pushState;
  const origReplace = history.replaceState;
  history.pushState = function (...args) {
    const result = origPush.apply(this, args);
    onNav('pushState');
    return result;
  };
  history.replaceState = function (...args) {
    const result = origReplace.apply(this, args);
    onNav('replaceState');
    return result;
  };
  const onPop = () => onNav('popstate');
  const onHash = () => onNav('hashchange');
  window.addEventListener('popstate', onPop);
  window.addEventListener('hashchange', onHash);
  cleanups.push(() => {
    history.pushState = origPush;
    history.replaceState = origReplace;
    window.removeEventListener('popstate', onPop);
    window.removeEventListener('hashchange', onHash);
  });

  // 7. Errors (JS exceptions, unhandled rejections, failed fetch calls)
  const onError = (e: ErrorEvent) => {
    push('error', {
      kind: 'js',
      message: e.message || 'Script error',
      source: e.filename ? clean(e.filename) : undefined,
      line: e.lineno || undefined,
      url: clean(location.href),
    });
  };
  const onRejection = (e: PromiseRejectionEvent) => {
    const msg = e.reason instanceof Error ? e.reason.message : String(e.reason ?? 'Unhandled rejection');
    push('error', { kind: 'promise', message: msg, url: clean(location.href) });
  };
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);
  cleanups.push(() => {
    window.removeEventListener('error', onError);
    window.removeEventListener('unhandledrejection', onRejection);
  });

  if (typeof window.fetch === 'function') {
    const origFetch = window.fetch.bind(window);
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const reqUrl =
        typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      // Never intercept the tracker's own requests
      if (reqUrl.startsWith(endpoint)) return origFetch(input, init);

      const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
      try {
        const res = await origFetch(input, init);
        if (res.status >= 400) {
          push('error', { kind: 'fetch', method, targetUrl: clean(reqUrl), status: res.status });
        }
        return res;
      } catch (err) {
        push('error', {
          kind: 'fetch',
          method,
          targetUrl: clean(reqUrl),
          message: err instanceof Error ? err.message : 'Network error',
        });
        throw err;
      }
    };
    cleanups.push(() => {
      window.fetch = origFetch;
    });
  }

  // 8. Page leaving: send what is left, then mark the session as ended
  const sendSessionEnd = () => {
    if (typeof navigator.sendBeacon !== 'function') return;
    navigator.sendBeacon(
      `${endpoint}/sessions/${sessionId}/end`,
      new Blob([JSON.stringify({ projectKey })], { type: 'text/plain;charset=UTF-8' }),
    );
  };
  const onPageHide = () => {
    queue.flushOnUnload();
    sendSessionEnd();
  };
  const onVisibility = () => {
    // Mobile browsers often skip pagehide, so also flush when the tab is hidden
    if (document.visibilityState === 'hidden') queue.flushOnUnload();
  };
  window.addEventListener('pagehide', onPageHide);
  document.addEventListener('visibilitychange', onVisibility);
  cleanups.push(() => {
    window.removeEventListener('pagehide', onPageHide);
    document.removeEventListener('visibilitychange', onVisibility);
  });

  // Initial page view
  push('navigation', { from: null, to: location.href, trigger: 'load', title: document.title });

  return {
    sessionId,
    flush: () => queue.flush(),
    getBufferedEvents: () => queue.getPending(),
<<<<<<< Updated upstream
=======
    identify: (userId: string, traits?: Record<string, unknown>) => {
      if (!userId.trim()) return;
      void ready
        .then(() =>
          fetch(`${endpoint}/sessions/${sessionId}/identify`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ projectKey, userId: userId.trim(), traits }),
            keepalive: true,
          }),
        )
        .catch((err) => {
          if (debug) console.warn('[tracker] identify failed', err);
        });
    },
>>>>>>> Stashed changes
    stop: () => {
      cleanups.forEach((fn) => fn());
      queue.stop();
    },
  };
}
