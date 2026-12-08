# SDK install guide

The SDK is a small TypeScript library (`@tracker/sdk`) that records a visit and sends it to your API.
It works in any website that uses a bundler (React, Vue, Vite, webpack, Next.js client code).
There is no plain `<script>` tag build yet.

## 1. Get a project key

In the dashboard open **Projects**, create a project for the website, and copy its key (`pk_...`).
Add the website's address in **Allowed origins**, exactly as it appears in the browser, for example `https://app.example.com`.
In production a project without allowed origins is rejected.

## 2. Install the SDK in the other project

The package is not on npm, so install it from a file:

```bash
# in the tracker repository
npm run build:sdk
npm pack -w @tracker/sdk            # creates tracker-sdk-0.1.0.tgz in the repository root

# in the website's project
npm install ../path/to/tracker-sdk-0.1.0.tgz
```

Rebuild and re-install the file whenever the SDK changes.

## 3. Start it once, as early as possible

```ts
import { initTracker } from '@tracker/sdk';

const tracker = initTracker({
  projectKey: 'pk_your_key',
  endpoint: 'https://api.yourcompany.com',   // address of the tracker API, not of your website
  enabled: true,
});
```

Call it once per page load (for a single-page app, in the entry file).

## Options

| Option | Default | Meaning |
|---|---|---|
| `projectKey` | required | Public key of the project |
| `endpoint` | required | Base URL of the tracker API |
| `enabled` | `true` | `false` turns everything off: nothing is recorded or sent |
| `debug` | `false` | Print captured events and delivery problems to the browser console |
| `batchSize` | `50` | Send when this many events are waiting |
| `batchMaxBytes` | `200000` | ...or when they reach this size |
| `flushIntervalMs` | `5000` | ...or after this many milliseconds |
| `privacy` | safe defaults | Masking and blocking rules, see below |

`initTracker` returns `{ sessionId, stop(), flush(), captureScreenshot(), getBufferedEvents() }`.

## Privacy

Rules run in the visitor's browser, before anything is sent.

| Rule | Effect |
|---|---|
| Inputs | Everything typed is replaced with `***` (`privacy.maskAllInputs`, default on). Passwords are always masked. |
| `data-tracker-block` attribute | The element is hidden completely in replays and screenshots |
| `data-tracker-mask` attribute | The element's text shows as `***` |
| Card number, one-time code and password fields | Blocked automatically through their `autocomplete` attribute |
| URLs | `?query` strings are removed (`privacy.stripUrlQuery`, default on) |

```ts
initTracker({
  projectKey, endpoint,
  privacy: {
    maskAllText: false,                 // true hides ALL text on the page
    blockSelector: '.chat-panel',       // extra elements to hide
    maskTextSelector: '.user-name',     // extra text to replace with ***
  },
});
```

```html
<div class="invoice" data-tracker-block>...</div>
<span data-tracker-mask>Jane Doe</span>
```

**Mark anything sensitive that is not an input** (chat messages, names, amounts). Unmarked text is recorded.

## Screenshots

```ts
await tracker.captureScreenshot();                                   // whole page
await tracker.captureScreenshot({ selector: '#checkout', label: 'Checkout' });
await tracker.captureScreenshot({ region: { x: 0, y: 0, width: 400, height: 250 } });
```

Returns `true` when the server stored it. Maximum 50 per session and 1.5 MB each. The library that draws the screenshot loads only when you call this.

## Consent

Nothing is recorded until `initTracker` runs:

```ts
if (userAgreedToRecording) {
  const tracker = initTracker({ projectKey, endpoint });
  // when consent is withdrawn:  tracker.stop();
}
```

See `docs/PRIVACY.md` for notice text and retention.

## Checking that it works

1. Open the website, click around, wait about 10 seconds.
2. The dashboard's **Sessions** page shows a new session for the project.
3. With `debug: true`, the browser console prints `[tracker] click ...` lines, and the Network tab shows `POST /events/batch` answered with 201.

## Troubleshooting

| Symptom | Cause |
|---|---|
| Console: CORS error | `endpoint` is wrong, or the API is not running |
| `401` on `/sessions` | Wrong project key |
| `403` on `/sessions` or `/events/batch` | The website's address is not in the project's allowed origins |
| Nothing at all, no errors | `enabled` is `false`, or `initTracker` is never called |
| Replay says "no full page snapshot" | The first batch was rejected; check the status codes in the Network tab |
