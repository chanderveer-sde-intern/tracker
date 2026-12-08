// Checks that sensitive text does NOT exist anywhere in what is stored for a session.
//
// Usage (Git Bash):
//   ADMIN_EMAIL=you@company.com ADMIN_PASSWORD='your-password' \
//   node scripts/verify-privacy.mjs <sessionId> "MySecretPass123" "4111111111111111" "123-45-6789" "TOP SECRET"
//
// Type those values into the test site first, then run this against the session you just recorded.
// Exit code 0 = none found (good), 1 = at least one found (privacy problem).

const API = process.env.API ?? 'http://localhost:4000';
const [sessionId, ...needles] = process.argv.slice(2);

if (!sessionId || needles.length === 0) {
  console.error('Usage: node scripts/verify-privacy.mjs <sessionId> "text 1" "text 2" ...');
  process.exit(2);
}
if (!process.env.ADMIN_EMAIL || !process.env.ADMIN_PASSWORD) {
  console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD (the admin created with npm run create-admin).');
  process.exit(2);
}

async function call(path, token, init = {}) {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  if (!res.ok) throw new Error(`${init.method ?? 'GET'} ${path} -> ${res.status}`);
  return res.json();
}

const { token } = await call('/auth/login', null, {
  method: 'POST',
  body: JSON.stringify({ email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD }),
});

// Everything stored for the session: the replay events AND every other event type
const replay = await call(`/sessions/${sessionId}/replay`, token);
let text = JSON.stringify(replay.events);
let scanned = replay.events.length;

let cursor = '';
do {
  const page = await call(`/sessions/${sessionId}/events?limit=2000${cursor ? `&cursor=${cursor}` : ''}`, token);
  text += JSON.stringify(page.data);
  scanned += page.data.length;
  cursor = page.nextCursor ?? '';
} while (cursor);

const shots = await call(`/sessions/${sessionId}/screenshots`, token);
text += JSON.stringify(shots); // screenshot metadata (url, label)

console.log(`Scanned ${scanned} stored events and ${shots.length} screenshot record(s) for session ${sessionId}\n`);

let leaks = 0;
for (const needle of needles) {
  // Also look for the JSON-escaped form of the text
  const escaped = JSON.stringify(needle).slice(1, -1);
  const found = text.includes(needle) || text.includes(escaped);
  console.log(`  ${found ? 'FOUND ' : 'absent'}  ${needle}`);
  if (found) leaks += 1;
}

console.log(
  leaks === 0
    ? '\nPASS: none of the sensitive values are stored.'
    : `\nFAIL: ${leaks} sensitive value(s) are stored. Check the privacy settings for those fields.`,
);
console.log('Screenshots are images, so also open them in the dashboard and look: typed values must show as stars.');
process.exit(leaks === 0 ? 0 : 1);
