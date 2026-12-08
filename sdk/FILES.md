# SDK Folder Reference (`@tracker/sdk`)

The `sdk/` package is the browser-side tracking library responsible for recording DOM sessions (`rrweb`), user interactions, privacy redaction, on-demand screenshots, and reliable batched delivery to the API.

---

## Configuration Files

### `sdk/package.json`
- **Purpose:** Defines the `@tracker/sdk` package metadata, entrypoints, dependencies, and build scripts.
- **Responsibilities:**
  - Exposes CJS (`dist/index.js`), ESM (`dist/index.mjs`), and TypeScript declarations (`dist/index.d.ts`).
  - Declares runtime dependencies: `rrweb` (DOM recording) and `html2canvas` (screenshot rendering).
  - Provides `build`, `dev` (watch), and `typecheck` scripts via `tsup` and `tsc`.

### `sdk/tsconfig.json`
- **Purpose:** TypeScript configuration for the SDK source.
- **Responsibilities:**
  - Extends `../tsconfig.base.json`.
  - Targets `ESNext` with `bundler` module resolution and `ES2022` + `DOM` libraries (`noEmit: true`, since `tsup` handles bundling/emitting).

---

## Source Files (`sdk/src/`)

### `sdk/src/index.ts`
- **Purpose:** Main public entrypoint (`initTracker`) and lifecycle coordinator for the SDK.
- **Responsibilities:**
  - Manages `sessionId` persistence in `sessionStorage` (`__tracker_session_id`).
  - Registers the session on startup via `POST /sessions` (`keepalive: true`), producing a `ready` promise that batches/screenshots wait on.
  - Initializes `EventQueue` and wires all event collectors:
    - `rrweb.record` for DOM snapshots and mutations (with `privacy` selectors/masking applied and `Meta` href cleaned).
    - Capture-phase `click` listener (coordinates + CSS path via `describeElement`).
    - Throttled `scroll` listener (250ms, tracks `x`, `y`, and `depthPct`).
    - SPA-aware `navigation` tracking (`load`, `history.pushState`, `history.replaceState`, `popstate`, `hashchange`).
  - Handles page unload (`pagehide` and `visibilitychange` when `hidden`) to flush queued events and beacon `POST /sessions/:id/end`.
  - Returns `TrackerHandle` (`sessionId`, `stop`, `flush`, `getBufferedEvents`, `captureScreenshot`).

### `sdk/src/privacy.ts`
- **Purpose:** Client-side privacy and redaction rules applied before any data leaves the browser.
- **Responsibilities:**
  - Defines `PrivacyOptions` and `MaskInputOptions`.
  - `resolvePrivacy`: Merges user options with safe defaults (`maskAllInputs: true`, `stripUrlQuery: true`, forced `password: true`, plus built-in `[data-tracker-block]`, `[data-tracker-mask]`, and sensitive `autocomplete` selectors for credit cards, OTPs, and passwords).
  - `cleanUrl`: Strips `?query` strings from URLs (while preserving `#hash` for hash-based SPA routes) when `stripUrlQuery` is enabled.

### `sdk/src/screenshot.ts`
- **Purpose:** On-demand screenshot capture and upload (`captureAndUpload`).
- **Responsibilities:**
  - Dynamically imports `html2canvas` only when `captureScreenshot()` is called so normal pages don't download it.
  - Applies privacy rules to the cloned DOM (`applyPrivacyToClone` masks input/textarea values and `[data-tracker-mask]` text; `ignoreElements` skips `blockSelector` elements) without altering the live page.
  - Crops to an optional `region`, downscales to `maxWidth` (default `1280`) / `maxHeight` (default `4000`), and encodes as JPEG (`quality` default `0.7`).
  - Converts the image blob to base64 and uploads it to `POST /screenshots` with metadata (`url`, `label`, `capturedAt`, `width`, `height`).

### `sdk/src/queue.ts`
- **Purpose:** Event batching, flushing, and retry engine (`EventQueue`).
- **Responsibilities:**
  - Buffers `TrackerEvent`s and flushes when `maxEvents`, `maxBytes`, or `flushIntervalMs` is reached.
  - Persists each `Batch` to the IndexedDB outbox before sending via `POST /events/batch` (waiting for session registration `ready` first).
  - Deletes confirmed batches on `2xx` (including `200` duplicate) or non-retryable `4xx` errors (except `408`/`429`).
  - Retries `408`, `429`, `5xx`, and network errors with exponential backoff (`2s` up to `60s`), and retries immediately when the browser fires `online`.
  - On unload (`flushOnUnload`), uses `navigator.sendBeacon` (`text/plain` to avoid CORS preflight) for payloads under `60_000` bytes, or keeps larger batches in the outbox for the next page load.

### `sdk/src/outbox.ts`
- **Purpose:** Persistent client-side batch storage.
- **Responsibilities:**
  - Wraps IndexedDB (`tracker-outbox` database, `batches` store keyed by `batchId`) with `putBatch`, `deleteBatch`, and `getAllBatches`.
  - Falls back transparently to an in-memory `Map` if `indexedDB` is unavailable or blocked, ensuring batches survive tab closes and offline periods when supported.

### `sdk/src/types.ts`
- **Purpose:** Shared core TypeScript data structures for event ingestion.
- **Responsibilities:**
  - Defines `TrackerEventType` (`'rrweb' | 'click' | 'scroll' | 'navigation'`), `TrackerEvent`, and `Batch` (the `POST /events/batch` payload with `batchId` for idempotency).

### `sdk/src/util.ts`
- **Purpose:** Small, dependency-free browser utilities.
- **Responsibilities:**
  - `generateId`: Generates UUID v4 strings using `crypto.randomUUID()` with a `Math.random()` fallback.
  - `estimateSize`: Estimates JSON byte/character length of an event for `maxBytes` batching checks.

