import type { Batch, TrackerEvent } from './types';
import { deleteBatch, getAllBatches, putBatch } from './outbox';
import { estimateSize, generateId } from './util';

export interface QueueOptions {
  endpoint: string;
  projectKey: string;
  sessionId: string;
  maxEvents: number; // flush when this many events are waiting
  maxBytes: number; // ...or when they reach this size
  flushIntervalMs: number; // ...or when this much time has passed
  ready: Promise<void>; // resolves once session registration finished (never rejects)
  debug: boolean;
}

// Browsers cap sendBeacon / keepalive bodies at about 64 KB
const BEACON_LIMIT = 60_000; 
const MAX_BACKOFF_MS = 60_000;

export class EventQueue {
  private pending: TrackerEvent[] = [];
  private pendingBytes = 0;
  private flushTimer: number;
  private retryTimer: number | null = null;
  private inFlight = new Set<string>();
  private failures = 0;
  private stopped = false;

  constructor(private opts: QueueOptions) {
    this.flushTimer = window.setInterval(() => void this.flush(), opts.flushIntervalMs);
    window.addEventListener('online', this.onOnline);
    // Send anything left over from earlier page loads (closed tab, offline, etc.)
    void this.retryOutbox();
  }

  add(event: TrackerEvent): void {
    this.pending.push(event);
    this.pendingBytes += estimateSize(event);
    if (this.pending.length >= this.opts.maxEvents || this.pendingBytes >= this.opts.maxBytes) {
      void this.flush();
    }
  }

  getPending(): TrackerEvent[] {
    return this.pending;
  }

  // Normal flush: save to the outbox first, then send.
  async flush(): Promise<void> {
    if (this.pending.length === 0) return;
    const batch = this.takeBatch();
    await putBatch(batch);
    await this.send(batch);
  }

  // Page is going away: fetch() may be cancelled, so use sendBeacon.
  // If the beacon is refused (too big / unsupported) keep the batch for the next page load.
  flushOnUnload(): void {
    if (this.pending.length === 0) return;
    const batch = this.takeBatch();
    const body = JSON.stringify(batch);

    let queued = false;
    if (body.length < BEACON_LIMIT && typeof navigator.sendBeacon === 'function') {
      // text/plain keeps this a "simple" request, so no CORS preflight is needed
      queued = navigator.sendBeacon(
        `${this.opts.endpoint}/events/batch`,
        new Blob([body], { type: 'text/plain;charset=UTF-8' }),
      );
    }
    if (!queued) void putBatch(batch);
  }

  stop(): void {
    this.flushOnUnload();
    this.stopped = true;
    window.clearInterval(this.flushTimer);
    if (this.retryTimer !== null) window.clearTimeout(this.retryTimer);
    window.removeEventListener('online', this.onOnline);
  }

  private takeBatch(): Batch {
    const batch: Batch = {
      batchId: generateId(),
      projectKey: this.opts.projectKey,
      sessionId: this.opts.sessionId,
      events: this.pending,
    };
    this.pending = [];
    this.pendingBytes = 0;
    return batch;
  }

  private async send(batch: Batch): Promise<void> {
    if (this.inFlight.has(batch.batchId)) return;
    this.inFlight.add(batch.batchId);
    try {
      await this.opts.ready; // let the session be registered first
      const body = JSON.stringify(batch);
      const res = await fetch(`${this.opts.endpoint}/events/batch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: body.length < BEACON_LIMIT,
      });

      if (res.ok) {
        // 201 accepted or 200 duplicate: either way the server has it
        await deleteBatch(batch.batchId);
        this.failures = 0;
      } else if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) {
        // Bad key, origin not allowed, invalid or too big: retrying can't help
        if (this.opts.debug) console.warn('[tracker] batch dropped, status', res.status);
        await deleteBatch(batch.batchId);
      } else {
        this.scheduleRetry(); // 5xx, 429, 408: try again later
      }
    } catch {
      this.scheduleRetry(); // network error
    } finally {
      this.inFlight.delete(batch.batchId);
    }
  }

  private async retryOutbox(): Promise<void> {
    const batches = await getAllBatches();
    for (const batch of batches) {
      if (this.stopped) break;
      await this.send(batch);
    }
  }

  // Exponential backoff: 2s, 4s, 8s ... up to 60s
  private scheduleRetry(): void {
    if (this.stopped || this.retryTimer !== null) return;
    this.failures += 1;
    const delay = Math.min(1000 * 2 ** this.failures, MAX_BACKOFF_MS);
    this.retryTimer = window.setTimeout(() => {
      this.retryTimer = null;
      void this.retryOutbox();
    }, delay);
  }

  // Connection is back: retry immediately instead of waiting for the backoff timer
  private onOnline = (): void => {
    this.failures = 0;
    if (this.retryTimer !== null) {
      window.clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    void this.retryOutbox();
  };
}
