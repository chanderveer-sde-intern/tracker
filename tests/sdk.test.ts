// SDK tests: delivery queue, retry, beacon, outbox and privacy rules.
// Run:  npm run test:sdk     (no server needed, the browser is faked)
import { afterEach, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { EventQueue } from '../sdk/src/queue';
import { deleteBatch, getAllBatches, putBatch } from '../sdk/src/outbox';
import { cleanUrl, resolvePrivacy } from '../sdk/src/privacy';
import { estimateSize, generateId } from '../sdk/src/util';

// ---- a tiny fake browser ---------------------------------------------------------------
type Listener = () => void;
const listeners = new Map<string, Listener[]>();
const g = globalThis as unknown as Record<string, unknown>;

g.window = globalThis;
g.addEventListener = (type: string, fn: Listener) => {
  listeners.set(type, [...(listeners.get(type) ?? []), fn]);
};
g.removeEventListener = (type: string, fn: Listener) => {
  listeners.set(type, (listeners.get(type) ?? []).filter((l) => l !== fn));
};
const fire = (type: string) => (listeners.get(type) ?? []).forEach((fn) => fn());

let beaconCalls: Array<{ url: string; body: Blob }> = [];
let beaconResult = true;
Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  writable: true,
  value: {
    sendBeacon: (url: string, body: Blob) => {
      beaconCalls.push({ url, body });
      return beaconResult;
    },
  },
});

interface FetchCall {
  url: string;
  init: { body?: unknown };
}
let calls: FetchCall[] = [];
// Each test decides how the "server" answers. Throwing means the network is down.
let respond: (call: FetchCall) => { status: number } = () => ({ status: 201 });
g.fetch = async (url: string, init: { body?: unknown }) => {
  const call = { url, init };
  calls.push(call);
  const r = respond(call);
  return { ok: r.status >= 200 && r.status < 300, status: r.status };
};

// ---- helpers ---------------------------------------------------------------------------
const queues: EventQueue[] = [];

function makeQueue(overrides: Record<string, unknown> = {}) {
  const q = new EventQueue({
    endpoint: 'http://api.test',
    projectKey: 'pk_test',
    sessionId: 'session-12345',
    maxEvents: 3,
    maxBytes: 1_000_000,
    flushIntervalMs: 60_000,
    ready: Promise.resolve(),
    debug: false,
    ...overrides,
  });
  queues.push(q);
  return q;
}

const event = (n: number) => ({ type: 'click' as const, timestamp: 1000 + n, data: { n } });
const sentBody = (i: number) => JSON.parse(String(calls[i].init.body));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitFor(condition: () => boolean | Promise<boolean>, ms = 2000) {
  const start = Date.now();
  while (!(await condition())) {
    if (Date.now() - start > ms) throw new Error('timed out waiting for condition');
    await sleep(5);
  }
}
const outboxSize = async () => (await getAllBatches()).length;

beforeEach(async () => {
  calls = [];
  beaconCalls = [];
  beaconResult = true;
  respond = () => ({ status: 201 });
  listeners.clear();
  for (const b of await getAllBatches()) await deleteBatch(b.batchId);
});

afterEach(() => {
  queues.splice(0).forEach((q) => q.stop()); // clears timers so the test run can exit
});

// ---- delivery queue ----------------------------------------------------------------------
describe('event queue', () => {
  test('sends one batch when the event limit is reached', async () => {
    const q = makeQueue();
    [1, 2, 3].forEach((n) => q.add(event(n)));

    await waitFor(() => calls.length === 1);
    const body = sentBody(0);
    assert.equal(calls[0].url, 'http://api.test/events/batch');
    assert.equal(body.events.length, 3);
    assert.equal(body.projectKey, 'pk_test');
    assert.equal(body.sessionId, 'session-12345');
    assert.match(body.batchId, /^[0-9a-f-]{36}$/);
  });

  test('sends a batch when the size limit is reached', async () => {
    const q = makeQueue({ maxEvents: 100, maxBytes: 50 });
    q.add({ type: 'click', timestamp: 1, data: { text: 'x'.repeat(100) } });
    await waitFor(() => calls.length === 1);
    assert.equal(sentBody(0).events.length, 1);
  });

  test('does not send anything below the limits', async () => {
    const q = makeQueue();
    q.add(event(1));
    await sleep(50);
    assert.equal(calls.length, 0);
    assert.equal(q.getPending().length, 1);
  });

  test('removes the batch from the outbox once the server confirms it', async () => {
    const q = makeQueue();
    [1, 2, 3].forEach((n) => q.add(event(n)));
    await waitFor(() => calls.length === 1);
    await waitFor(async () => (await outboxSize()) === 0);
  });

  test('keeps the batch when the network is down and re-sends the SAME batch after reconnecting', async () => {
    respond = () => {
      throw new Error('network down');
    };
    const q = makeQueue();
    [1, 2, 3].forEach((n) => q.add(event(n)));

    await waitFor(() => calls.length === 1);
    await waitFor(async () => (await outboxSize()) === 1);
    await sleep(20); // let the failed attempt finish before the connection "returns"
    const batchId = sentBody(0).batchId;

    respond = () => ({ status: 201 });
    fire('online');

    await waitFor(() => calls.length === 2);
    assert.equal(sentBody(1).batchId, batchId, 'the retry must reuse the batch id so the server can ignore duplicates');
    await waitFor(async () => (await outboxSize()) === 0);
  });

  test('keeps the batch and retries when the server has a temporary error (503)', async () => {
    respond = () => ({ status: 503 });
    const q = makeQueue();
    [1, 2, 3].forEach((n) => q.add(event(n)));

    await waitFor(() => calls.length === 1);
    await sleep(50);
    assert.equal(await outboxSize(), 1, 'a 503 must not lose the batch');

    respond = () => ({ status: 201 });
    fire('online');
    await waitFor(async () => (await outboxSize()) === 0);
  });

  test('drops a batch the server rejects for good (403) instead of retrying forever', async () => {
    respond = () => ({ status: 403 });
    const q = makeQueue();
    [1, 2, 3].forEach((n) => q.add(event(n)));

    await waitFor(() => calls.length === 1);
    await waitFor(async () => (await outboxSize()) === 0);
    fire('online');
    await sleep(50);
    assert.equal(calls.length, 1, 'no retry after a permanent rejection');
  });

  test('sends leftover batches from an earlier page load when a new queue starts', async () => {
    await putBatch({
      batchId: 'old-batch-0001',
      projectKey: 'pk_old',
      sessionId: 'old-session-1',
      events: [event(1)],
    });
    makeQueue();

    await waitFor(() => calls.length === 1);
    assert.equal(sentBody(0).batchId, 'old-batch-0001');
    assert.equal(sentBody(0).projectKey, 'pk_old');
    await waitFor(async () => (await outboxSize()) === 0);
  });

  test('uses sendBeacon (as text/plain) when the page unloads', async () => {
    const q = makeQueue();
    q.add(event(1));
    q.flushOnUnload();

    assert.equal(beaconCalls.length, 1);
    assert.equal(beaconCalls[0].url, 'http://api.test/events/batch');
    assert.ok(beaconCalls[0].body.type.startsWith('text/plain'));
    assert.equal(JSON.parse(await beaconCalls[0].body.text()).events.length, 1);
    assert.equal(q.getPending().length, 0);
    assert.equal(await outboxSize(), 0);
  });

  test('keeps the batch in the outbox when the browser refuses the beacon', async () => {
    beaconResult = false;
    const q = makeQueue();
    q.add(event(1));
    q.flushOnUnload();
    await waitFor(async () => (await outboxSize()) === 1);
  });
});

// ---- privacy rules -----------------------------------------------------------------------
describe('privacy', () => {
  test('safe defaults', () => {
    const p = resolvePrivacy();
    assert.equal(p.maskAllInputs, true);
    assert.equal(p.stripUrlQuery, true);
    assert.ok(p.blockSelector.includes('[data-tracker-block]'));
    assert.ok(p.blockSelector.includes('input[autocomplete^="cc-"]'));
    assert.ok(p.maskTextSelector.includes('[data-tracker-mask]'));
  });

  test('password stays masked even if the website tries to switch it off', () => {
    const p = resolvePrivacy({ maskAllInputs: false, maskInputOptions: { email: true, password: false } });
    assert.equal(p.maskInputOptions.password, true);
    assert.equal(p.maskInputOptions.email, true);
  });

  test('maskAllText and custom selectors are added to the defaults', () => {
    const p = resolvePrivacy({ maskAllText: true, blockSelector: '.chat', maskTextSelector: '.name' });
    assert.ok(p.maskTextSelector.split(',').includes('*'));
    assert.ok(p.maskTextSelector.split(',').includes('.name'));
    assert.ok(p.blockSelector.split(',').includes('.chat'));
    assert.ok(p.blockSelector.split(',').includes('[data-tracker-block]'));
  });

  test('cleanUrl removes the query string and keeps the hash', () => {
    assert.equal(cleanUrl('http://site.test/pay?token=abc#/step2', true), 'http://site.test/pay#/step2');
    assert.equal(cleanUrl('http://site.test/pay?token=abc', false), 'http://site.test/pay?token=abc');
    assert.equal(cleanUrl('not a url', true), 'not a url');
  });
});

// ---- helpers -----------------------------------------------------------------------------
describe('util', () => {
  test('generateId returns unique UUID-shaped ids', () => {
    const ids = new Set(Array.from({ length: 200 }, () => generateId()));
    assert.equal(ids.size, 200);
    assert.match([...ids][0], /^[0-9a-f]{8}-[0-9a-f]{4}-/);
  });

  test('estimateSize measures the JSON length', () => {
    assert.equal(estimateSize({ a: 1 }), JSON.stringify({ a: 1 }).length);
  });
});
