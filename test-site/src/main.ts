import { initTracker } from '@chanderveerthakur/tracker-sdk';

// Paste the projectKey returned by POST /projects here (or set VITE_PROJECT_KEY).
const projectKey = import.meta.env.VITE_PROJECT_KEY ?? 'pk_replace_me';

const tracker = initTracker({
  projectKey,
  endpoint: import.meta.env.VITE_API_URL ?? 'http://localhost:4000',
  enabled: true,
  debug: true,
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
<<<<<<< Updated upstream
=======
// The recorded URL must NOT contain ?token=secret123
document.getElementById('go-query')!.onclick = go('/account?token=secret123', 'Account');
>>>>>>> Stashed changes
