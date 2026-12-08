import { initTracker } from '@tracker/sdk';

// Paste the projectKey returned by POST /projects here (or set VITE_PROJECT_KEY).
const projectKey = import.meta.env.VITE_PROJECT_KEY ?? 'pk_replace_me';

const tracker = initTracker({
  projectKey,
  endpoint: import.meta.env.VITE_API_URL ?? 'http://localhost:4000',
  enabled: true,
  debug: true,
  // Privacy defaults are already on (inputs masked, passwords always masked, ?query removed).
  // Examples of extra rules:
  // privacy: { maskAllInputs: false, maskInputOptions: { email: true }, blockSelector: '.chat-panel' },
});

console.log('Tracker session:', tracker.sessionId);
(window as unknown as { tracker: typeof tracker }).tracker = tracker;

const title = document.getElementById('title')!;
const go = (path: string, label: string) => () => {
  history.pushState({}, '', path);
  title.textContent = label;
};
document.getElementById('go-home')!.onclick = go('/', 'Home');
document.getElementById('go-pricing')!.onclick = go('/pricing', 'Pricing');
document.getElementById('go-about')!.onclick = go('/about', 'About');
// The recorded URL must NOT contain ?token=secret123
document.getElementById('go-query')!.onclick = go('/account?token=secret123', 'Account');

const status = document.getElementById('shot-status')!;
const shoot = (label: string, options: Parameters<typeof tracker.captureScreenshot>[0]) => async () => {
  status.textContent = 'capturing...';
  const ok = await tracker.captureScreenshot({ label, ...options });
  status.textContent = ok ? `saved "${label}"` : 'failed (see console)';
};
document.getElementById('shot-page')!.onclick = shoot('Whole page', {});
document.getElementById('shot-element')!.onclick = shoot('Account box', { selector: '#account-box' });
document.getElementById('shot-region')!.onclick = shoot('Top-left region', {
  region: { x: 0, y: 0, width: 400, height: 250 },
});
