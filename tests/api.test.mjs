// End-to-end API tests: security, data isolation, ingestion, replay order, screenshots.
// They talk to a RUNNING API (development mode) and need an admin account.
//
//   Git Bash:    ADMIN_EMAIL=you@company.com ADMIN_PASSWORD='your-password' npm run test:api
//   PowerShell:  $env:ADMIN_EMAIL='you@company.com'; $env:ADMIN_PASSWORD='your-password'; npm run test:api
//
// Test data is named e2e-... . Sessions are deleted at the end; remove leftover projects with:
//   DELETE FROM projects WHERE name LIKE 'e2e-%';
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const API = process.env.API ?? 'http://localhost:4000';
const EMAIL = process.env.ADMIN_EMAIL;
const PASSWORD = process.env.ADMIN_PASSWORD;
const JPEG_B64 = '/9j/4AAQSkZJRgABAQEASABIAAD/2Q=='; // starts like a JPEG file

async function http(method, path, { body, token, headers = {}, raw = false } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
  });
  let json = null;
  try {
    json = await res.json();
  } catch {
    /* not JSON (an image, for example) */
  }
  return { status: res.status, json, headers: res.headers };
}

// An rrweb event as the SDK sends it: wrapper { type, timestamp, data } around the rrweb event
const rrweb = (type, timestamp, data = {}) => ({
  type: 'rrweb',
  timestamp,
  data: { type, timestamp, data },
});
const click = (timestamp, extra = {}) => ({
  type: 'click',
  timestamp,
  data: { x: 1, y: 2, target: 'button#cta', url: 'http://site.test/', ...extra },
});
const nav = (timestamp, to) => ({
  type: 'navigation',
  timestamp,
  data: { from: null, to, trigger: 'load', title: 'T' },
});

describe('API end to end', () => {
  let token;
  let A;
  let B;
  const created = []; // session ids to delete at the end
  const T = Date.now() - 60_000;

  const newSession = () => {
    const id = `e2e-${randomUUID()}`;
    created.push(id);
    return id;
  };
  async function makeProject(name, allowedOrigins) {
    const r = await http('POST', '/projects', {
      token,
      body: { name: `${name}-${Date.now()}`, ...(allowedOrigins ? { allowedOrigins } : {}) },
    });
    assert.equal(r.status, 201, `could not create project: ${JSON.stringify(r.json)}`);
    return r.json;
  }
  const sendBatch = (project, sessionId, events, { batchId = randomUUID(), headers } = {}) =>
    http('POST', '/events/batch', {
      headers,
      body: { batchId, projectKey: project.projectKey, sessionId, events },
    });
  const session = async (id) => (await http('GET', `/sessions/${id}`, { token })).json;

  before(async () => {
    assert.ok(EMAIL && PASSWORD, 'Set ADMIN_EMAIL and ADMIN_PASSWORD (create one with: npm run create-admin)');
    const login = await http('POST', '/auth/login', { body: { email: EMAIL, password: PASSWORD } });
    assert.equal(login.status, 200, 'admin login failed: wrong credentials, or the API is not running');
    token = login.json.token;
    A = await makeProject('e2e-A');
    B = await makeProject('e2e-B');
  });

  after(async () => {
    for (const id of created) await http('DELETE', `/sessions/${id}`, { token });
  });

  // ---------------------------------------------------------------------------------------
  describe('security', () => {
    test('admin routes need a login', async () => {
      assert.equal((await http('GET', '/projects')).status, 401);
      assert.equal((await http('GET', '/sessions')).status, 401);
      assert.equal((await http('POST', '/projects', { body: { name: 'x' } })).status, 401);
      assert.equal((await http('GET', '/sessions/anything/replay')).status, 401);
    });

    test('a wrong password is rejected', async () => {
      const r = await http('POST', '/auth/login', { body: { email: EMAIL, password: 'definitely-wrong-password' } });
      assert.equal(r.status, 401);
    });

    test('an invalid project key is rejected on every SDK route', async () => {
      const sid = newSession();
      const bad = 'pk_does_not_exist';
      assert.equal((await http('POST', '/sessions', { body: { projectKey: bad, sessionId: sid } })).status, 401);
      assert.equal((await sendBatch({ projectKey: bad }, sid, [click(T)])).status, 401);
      const shot = { projectKey: bad, sessionId: sid, url: 'http://x/', width: 10, height: 10, mimeType: 'image/jpeg', data: JPEG_B64 };
      assert.equal((await http('POST', '/screenshots', { body: shot })).status, 401);
    });

    test('a project with allowed origins rejects every other origin', async () => {
      const P = await makeProject('e2e-origin', ['http://allowed.test']);
      const body = { projectKey: P.projectKey, sessionId: newSession(), url: 'http://allowed.test/' };
      assert.equal((await http('POST', '/sessions', { body })).status, 403, 'no Origin header');
      assert.equal((await http('POST', '/sessions', { body, headers: { Origin: 'http://evil.test' } })).status, 403);
      assert.equal((await http('POST', '/sessions', { body, headers: { Origin: 'http://allowed.test' } })).status, 201);
    });

    test('oversized payloads are rejected (413)', async () => {
      const small = await http('POST', '/projects', { token, raw: true, body: JSON.stringify({ name: 'x'.repeat(200_000) }) });
      assert.equal(small.status, 413, 'admin routes accept at most 100 KB');

      const huge = JSON.stringify({ padding: 'x'.repeat(12 * 1024 * 1024) });
      const r = await http('POST', '/events/batch', { raw: true, body: huge });
      assert.equal(r.status, 413, 'event batches accept at most 10 MB');
    });

    test('malformed batches are rejected (400)', async () => {
      const sid = newSession();
      assert.equal((await sendBatch(A, sid, [])).status, 400, 'empty events');
      assert.equal((await sendBatch(A, sid, [{ type: 'bogus', timestamp: T, data: {} }])).status, 400, 'unknown type');
      assert.equal((await sendBatch(A, sid, [click(T)], { batchId: 'not-a-uuid' })).status, 400, 'bad batch id');
    });
  });

  // ---------------------------------------------------------------------------------------
  describe('data isolation between two projects', () => {
    test("one project's sessions and events never show up in the other", async () => {
      const sA = newSession();
      const sB = newSession();
      assert.equal((await sendBatch(A, sA, [nav(T, 'http://a.test/'), click(T + 5, { marker: 'ONLY-A' })])).status, 201);
      assert.equal((await sendBatch(B, sB, [nav(T, 'http://b.test/'), click(T + 5, { marker: 'ONLY-B' })])).status, 201);

      const listA = (await http('GET', `/sessions?projectId=${A.id}`, { token })).json;
      const listB = (await http('GET', `/sessions?projectId=${B.id}`, { token })).json;
      assert.deepEqual(listA.data.map((s) => s.id), [sA]);
      assert.deepEqual(listB.data.map((s) => s.id), [sB]);

      const eventsA = JSON.stringify((await http('GET', `/sessions/${sA}/events`, { token })).json);
      assert.ok(eventsA.includes('ONLY-A'));
      assert.ok(!eventsA.includes('ONLY-B'));
    });

    test("a project's key cannot write into, end or attach screenshots to another project's session", async () => {
      const sA = newSession();
      assert.equal((await sendBatch(A, sA, [click(T)])).status, 201);
      const before = (await session(sA)).eventCount;

      assert.equal((await sendBatch(B, sA, [click(T + 1, { marker: 'INTRUDER' })])).status, 403);
      const end = await http('POST', `/sessions/${sA}/end`, { body: { projectKey: B.projectKey } });
      assert.equal(end.status, 403);
      const shot = { projectKey: B.projectKey, sessionId: sA, url: 'http://x/', width: 10, height: 10, mimeType: 'image/jpeg', data: JPEG_B64 };
      assert.equal((await http('POST', '/screenshots', { body: shot })).status, 403);

      assert.equal((await session(sA)).eventCount, before, 'the intruder batch must not be stored');
    });

    test("deleting one project's session leaves the other project's data alone", async () => {
      const sA = newSession();
      const sB = newSession();
      await sendBatch(A, sA, [click(T)]);
      await sendBatch(B, sB, [click(T)]);

      assert.equal((await http('DELETE', `/sessions/${sA}`, { token })).status, 200);
      assert.equal((await http('GET', `/sessions/${sA}`, { token })).status, 404);
      assert.equal((await http('GET', `/sessions/${sB}`, { token })).status, 200);
    });
  });

  // ---------------------------------------------------------------------------------------
  describe('ingestion', () => {
    test('the same batch sent twice is stored once', async () => {
      const sid = newSession();
      const batchId = randomUUID();
      const events = [nav(T, 'http://site.test/'), click(T + 10), click(T + 20)];

      const first = await sendBatch(A, sid, events, { batchId });
      const second = await sendBatch(A, sid, events, { batchId });
      assert.equal(first.status, 201);
      assert.equal(second.status, 200);
      assert.equal(second.json.status, 'duplicate');

      const s = await session(sid);
      assert.equal(s.eventCount, 3, 'events must be counted once');
      assert.equal(s.pageCount, 1);
      assert.equal(s.durationMs, 20);
    });

    test('the timeline is chronological and can be filtered by type', async () => {
      const sid = newSession();
      await sendBatch(A, sid, [click(T + 300), nav(T, 'http://site.test/'), rrweb(3, T + 100), click(T + 200)]);

      const all = (await http('GET', `/sessions/${sid}/events?types=navigation,click`, { token })).json.data;
      assert.deepEqual(all.map((e) => e.type), ['navigation', 'click', 'click']);
      const times = all.map((e) => Date.parse(e.timestamp));
      assert.deepEqual(times, [...times].sort((a, b) => a - b));
    });
  });

  // ---------------------------------------------------------------------------------------
  describe('replay acceptance', () => {
    test('events come back in playback order even when batches arrive out of order', async () => {
      const sid = newSession();
      const late = [rrweb(3, T + 500, { source: 1 }), rrweb(3, T + 1500, { source: 2 })];
      const early = [
        rrweb(4, T, { href: 'http://site.test/', width: 1000, height: 700 }), // Meta
        rrweb(2, T, { node: { type: 0, childNodes: [] }, initialOffset: { top: 0, left: 0 } }), // FullSnapshot, same millisecond
        rrweb(3, T + 100, { source: 0 }),
      ];
      assert.equal((await sendBatch(A, sid, late)).status, 201); // arrives first
      assert.equal((await sendBatch(A, sid, early)).status, 201);

      const r = await http('GET', `/sessions/${sid}/replay`, { token });
      assert.equal(r.status, 200);
      assert.deepEqual(r.json.events.map((e) => e.type), [4, 2, 3, 3, 3], 'Meta, then snapshot, then changes');
      const times = r.json.events.map((e) => e.timestamp);
      assert.deepEqual(times, [...times].sort((a, b) => a - b));
      assert.equal(r.json.meta.hasFullSnapshot, true);
      assert.equal(r.json.meta.eventCount, 5);
      assert.equal(r.json.meta.firstTimestamp, T);
      assert.equal(r.json.meta.lastTimestamp, T + 1500);

      const s = await session(sid);
      assert.equal(s.eventCount, 5);
      assert.equal(s.durationMs, 1500);
    });

    test('changes that arrive before any snapshot are dropped', async () => {
      const sid = newSession();
      await sendBatch(A, sid, [rrweb(3, T - 50), rrweb(4, T), rrweb(2, T), rrweb(3, T + 10)]);
      const r = (await http('GET', `/sessions/${sid}/replay`, { token })).json;
      assert.deepEqual(r.events.map((e) => e.type), [4, 2, 3]);
      assert.equal(r.meta.droppedBeforeSnapshot, 1);
    });

    test('a session without a snapshot is reported as not replayable', async () => {
      const sid = newSession();
      await sendBatch(A, sid, [rrweb(3, T), rrweb(3, T + 5)]);
      const r = (await http('GET', `/sessions/${sid}/replay`, { token })).json;
      assert.equal(r.meta.hasFullSnapshot, false);
      assert.deepEqual(r.events, []);
    });

    test('a large session (about 2700 events across several batches) replays completely and in order', async () => {
      const sid = newSession();
      const pad = 'x'.repeat(200);
      const chunk = (b) => Array.from({ length: 900 }, (_, i) => rrweb(3, T + 10 + b * 900 + i, { pad, n: b * 900 + i }));

      assert.equal((await sendBatch(A, sid, [rrweb(4, T), rrweb(2, T), ...chunk(0)])).status, 201);
      assert.equal((await sendBatch(A, sid, chunk(2))).status, 201); // out of order on purpose
      assert.equal((await sendBatch(A, sid, chunk(1))).status, 201);

      const r = (await http('GET', `/sessions/${sid}/replay`, { token })).json;
      assert.equal(r.events.length, 2 + 2700);
      assert.equal(r.meta.truncated, false);
      const times = r.events.map((e) => e.timestamp);
      assert.deepEqual(times, [...times].sort((a, b) => a - b));
      assert.equal(r.events[r.events.length - 1].data.n, 2699);
    });
  });

  // ---------------------------------------------------------------------------------------
  describe('screenshots', () => {
    test('upload, list, view with login, and removal with the session', async () => {
      const sid = newSession();
      await sendBatch(A, sid, [click(T)]);
      const shot = { projectKey: A.projectKey, sessionId: sid, url: 'http://site.test/', label: 'E2E', width: 100, height: 80, mimeType: 'image/jpeg', data: JPEG_B64 };

      const up = await http('POST', '/screenshots', { body: shot });
      assert.equal(up.status, 201);

      const list = (await http('GET', `/sessions/${sid}/screenshots`, { token })).json;
      assert.equal(list.length, 1);
      assert.equal(list[0].label, 'E2E');

      const withLogin = await fetch(`${API}/screenshots/${up.json.id}/image`, { headers: { Authorization: `Bearer ${token}` } });
      assert.equal(withLogin.status, 200);
      assert.equal(withLogin.headers.get('content-type'), 'image/jpeg');
      assert.equal((await fetch(`${API}/screenshots/${up.json.id}/image`)).status, 401);

      assert.equal((await http('DELETE', `/sessions/${sid}`, { token })).json.files, 1);
      assert.equal((await fetch(`${API}/screenshots/${up.json.id}/image`, { headers: { Authorization: `Bearer ${token}` } })).status, 404);
    });

    test('a file that is not the declared type is rejected', async () => {
      const sid = newSession();
      const r = await http('POST', '/screenshots', {
        body: { projectKey: A.projectKey, sessionId: sid, url: 'http://x/', width: 10, height: 10, mimeType: 'image/png', data: JPEG_B64 },
      });
      assert.equal(r.status, 400);
    });

    test('an oversized screenshot is rejected', async () => {
      const sid = newSession();
      const r = await http('POST', '/screenshots', {
        body: { projectKey: A.projectKey, sessionId: sid, url: 'http://x/', width: 10, height: 10, mimeType: 'image/jpeg', data: `/9j/${'A'.repeat(2_300_000)}` },
      });
      assert.equal(r.status, 413);
    });
  });
});
