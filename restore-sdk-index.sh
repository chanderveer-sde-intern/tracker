#!/usr/bin/env bash
# Restores sdk/src/index.ts to the Day 4 version (privacy rules + captureScreenshot) and rebuilds the SDK.
# Run from the monorepo ROOT:   bash restore-sdk-index.sh
# Your current file is saved as sdk/src/index.ts.bak first. Nothing else is changed.
set -euo pipefail

if [ ! -f sdk/src/queue.ts ]; then
  echo "Run this from the monorepo root (the folder containing /sdk)." >&2
  exit 1
fi

# The two files index.ts depends on must be the Day 4 versions
missing=0
grep -q "resolvePrivacy" sdk/src/privacy.ts 2>/dev/null || { echo "sdk/src/privacy.ts is missing or old (no resolvePrivacy). Run day4-complete.sh instead." >&2; missing=1; }
grep -q "captureAndUpload" sdk/src/screenshot.ts 2>/dev/null || { echo "sdk/src/screenshot.ts is missing or old (no captureAndUpload). Run day4-complete.sh instead." >&2; missing=1; }
[ "$missing" -eq 0 ] || exit 1

if [ -f sdk/src/index.ts ]; then
  cp sdk/src/index.ts sdk/src/index.ts.bak
  echo "Backed up the current file to sdk/src/index.ts.bak"
fi

cat > sdk/src/index.ts <<'EOF'
import { record } from 'rrweb';
import { EventQueue } from './queue';
import { cleanUrl, resolvePrivacy } from './privacy';
import type { PrivacyOptions } from './privacy';
import { captureAndUpload } from './screenshot';
import type { ScreenshotOptions } from './screenshot';
import type { TrackerEvent, TrackerEventType } from './types';
import { generateId } from './util';

export type { TrackerEvent, TrackerEventType } from './types';
export type { PrivacyOptions } from './privacy';
export type { ScreenshotOptions } from './screenshot';

export interface TrackerOptions {
  projectKey: string;
  endpoint: string;
  enabled?: boolean;
  debug?: boolean;
  batchSize?: number; // events per batch (default 50)
  batchMaxBytes?: number; // bytes per batch (default 200000)
  flushIntervalMs?: number; // max wait before sending (default 5000)
  privacy?: PrivacyOptions; // masking and redaction (safe defaults)
}

export interface TrackerHandle {
  sessionId: string;
  stop: () => void;
  flush: () => Promise<void>;
  getBufferedEvents: () => TrackerEvent[]; // events not yet batched (debugging)
  /** Capture an element or region and upload it to this session. Resolves true on success. */
  captureScreenshot: (options?: ScreenshotOptions) => Promise<boolean>;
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
    return {
      sessionId,
      stop: () => {},
      flush: async () => {},
      getBufferedEvents: () => [],
      captureScreenshot: async () => false,
    };
  }

  const privacy = resolvePrivacy(options.privacy);
  // Every URL we record goes through this
  const clean = (url: string) => cleanUrl(url, privacy.stripUrlQuery);

  // 1. Register the session. Batches wait for this (success or failure) before sending.
  const ready: Promise<void> = fetch(`${endpoint}/sessions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      projectKey,
      sessionId,
      url: clean(location.href),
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

  // 3. rrweb DOM recording, with privacy rules applied at the source
  const stopRecording = record({
    emit: (event) => {
      // rrweb's Meta event (type 4) carries the page URL as well
      if (event.type === 4) {
        const meta = event.data as unknown as { href?: string };
        if (meta.href) meta.href = clean(meta.href);
      }
      push('rrweb', event, event.timestamp);
    },
    maskAllInputs: privacy.maskAllInputs,
    maskInputOptions: privacy.maskInputOptions,
    blockSelector: privacy.blockSelector,
    maskTextSelector: privacy.maskTextSelector,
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
      url: clean(location.href),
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
        url: clean(location.href),
      });
    }, 250);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  cleanups.push(() => window.removeEventListener('scroll', onScroll));

  // 6. Navigation (SPA aware)
  let lastUrl = location.href;
  const onNav = (trigger: string) => {
    if (location.href === lastUrl) return;
    push('navigation', {
      from: clean(lastUrl),
      to: clean(location.href),
      trigger,
      title: document.title,
    });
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

  // 7. Page leaving: send what is left, then mark the session as ended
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
  push('navigation', { from: null, to: clean(location.href), trigger: 'load', title: document.title });

  return {
    sessionId,
    flush: () => queue.flush(),
    getBufferedEvents: () => queue.getPending(),
    // Wait until the session is registered, then capture and upload
    captureScreenshot: (opts) =>
      ready.then(() =>
        captureAndUpload({ endpoint, projectKey, sessionId, privacy, clean, debug }, opts),
      ),
    stop: () => {
      cleanups.forEach((fn) => fn());
      queue.stop();
    },
  };
}
EOF

echo "Restored sdk/src/index.ts"
echo ""
echo "Checks (each line must print a number of 1 or more):"
printf "  resolvePrivacy used:      "; grep -c "resolvePrivacy" sdk/src/index.ts
printf "  masking passed to rrweb:  "; grep -c "maskInputOptions: privacy.maskInputOptions" sdk/src/index.ts
printf "  blocking passed to rrweb: "; grep -c "blockSelector: privacy.blockSelector" sdk/src/index.ts
printf "  captureScreenshot:        "; grep -c "captureScreenshot" sdk/src/index.ts
printf "  URLs cleaned:             "; grep -c "clean(location.href)" sdk/src/index.ts

echo ""
echo "Rebuilding the SDK..."
npm run build:sdk

echo ""
echo "Next: restart the TypeScript server in your editor, restart 'npm run dev:site',"
echo "and delete any sessions recorded while privacy was off."
