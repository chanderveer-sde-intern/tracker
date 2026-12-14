import { initTracker } from '@chanderveerthakur/tracker-sdk';

const tracker = initTracker({
  projectKey: 'pk_19ef3f94701b3e248d135f9a',
  endpoint: 'https://tracker-o4vq.onrender.com',
  enabled: true,
  debug: true,
});

const statusEl = document.getElementById('status')!;
statusEl.textContent = `Session ID: ${tracker.sessionId}`;

const heading = document.getElementById('heading')!;
const go = (path: string, label: string) => () => {
  history.pushState({}, '', path);
  heading.textContent = label;
};

document.getElementById('nav-home')!.onclick = go('/', 'Home');
document.getElementById('nav-pricing')!.onclick = go('/pricing', 'Pricing');
document.getElementById('nav-about')!.onclick = go('/about', 'About');

let count = 0;
const countBtn = document.getElementById('count-btn')!;
countBtn.onclick = () => {
  count += 1;
  countBtn.textContent = `Clicked ${count} times`;
};

