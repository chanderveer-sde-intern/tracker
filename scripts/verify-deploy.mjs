// Checks a deployed API: health, login protection and CORS.
//
//   node scripts/verify-deploy.mjs https://api.example.com https://app.example.com
//                                  (API address)          (dashboard address, optional)
//
// Exit code 0 = everything passed.
const api = (process.argv[2] ?? '').replace(/\/$/, '');
const dashboard = (process.argv[3] ?? '').replace(/\/$/, '');
if (!api) {
  console.error('Usage: node scripts/verify-deploy.mjs <api-url> [dashboard-url]');
  process.exit(2);
}

let failed = 0;
function check(name, ok, detail = '') {
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `   ${detail}`}`);
  if (!ok) failed += 1;
}
async function preflight(origin, method, path) {
  const res = await fetch(`${api}${path}`, {
    method: 'OPTIONS',
    headers: { Origin: origin, 'Access-Control-Request-Method': method },
  });
  return res.headers.get('access-control-allow-origin');
}

console.log(`Checking ${api}`);

const health = await fetch(`${api}/health`).catch((e) => ({ ok: false, status: String(e) }));
check('GET /health returns 200', health.ok, `got ${health.status}`);
if (health.ok) check('health says ok', (await health.json()).status === 'ok');

const admin = await fetch(`${api}/projects`);
check('admin routes are locked without a login (401)', admin.status === 401, `got ${admin.status}`);

check(
  'headers include X-Content-Type-Options: nosniff',
  health.headers?.get?.('x-content-type-options') === 'nosniff',
);
check('X-Powered-By is hidden', !health.headers?.get?.('x-powered-by'));

check(
  'an unknown website gets no CORS access to the admin API',
  (await preflight('https://evil.example.com', 'GET', '/projects')) === null,
);
if (dashboard) {
  check(
    'the dashboard origin is allowed to call the admin API',
    (await preflight(dashboard, 'GET', '/projects')) === dashboard,
    'check DASHBOARD_ORIGINS in api/.env',
  );
}

const docs = await fetch(`${api}/docs`);
console.log(`  info  /docs is ${docs.ok ? 'ON (fine in development; off in production unless ENABLE_API_DOCS=true)' : 'off'}`);

console.log(failed === 0 ? '\nAll checks passed.' : `\n${failed} check(s) failed.`);
process.exit(failed === 0 ? 0 : 1);
