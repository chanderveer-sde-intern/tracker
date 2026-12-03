# Project Structure & File Reference

Monorepo for a session-replay system (`sdk` → `api` → `dashboard`, plus `test-site`).

## Root
- `package.json` — npm workspaces (`sdk`, `api`, `dashboard`, `test-site`) and top-level dev, build, lint, and format scripts.
- `tsconfig.base.json` — Shared TypeScript compiler options (`ES2022`, `strict`).
- `eslint.config.mjs` — Flat ESLint config for JS/TS (ignores `dist`, `node_modules`, `generated`).
- `.prettierrc` / `.prettierignore` — Prettier formatting configuration and exclusions.
- `check.sh` — End-to-end API smoke test (`curl` + `node`) covering health, projects, sessions, idempotent batching, replay, timeline, session end, and origin allowlists.
- `day2.sh` / `day3.sh` — Incremental patch scripts that generated Day 2 (ingestion/persistence) and Day 3 (replay/dashboard) files.

## `api/` — Express + Prisma Backend
- `api/package.json`, `api/tsconfig.json`, `api/.env`, `api/.env.example` — Package scripts, TS config, and environment variables (`DATABASE_URL`, `PORT`, rate/body limits).
- `api/prisma/schema.prisma` — PostgreSQL schema: `Project`, `Session`, `EventBatch` (idempotency guard), `Event` (with `seq` tie-breaker), `Screenshot`, `AdminUser`.
- `api/prisma/migrations/` — Prisma SQL migration history.
- `api/src/index.ts` — Express 5 server setup: `pino-http` logging, open CORS, gzip `compression`, `/health`, rate-limited `/events` (10 MB limit) and `/projects` / `/sessions` (100 KB limit), 404/error handling, and graceful shutdown.
- `api/src/db.ts` — Exports the shared `PrismaClient` instance.
- `api/src/logger.ts` — `pino` logger with header redaction and `pino-pretty` in development.
- `api/src/errors.ts` — `HttpError` class carrying HTTP status, message, and optional details.
- `api/src/middleware/errorHandler.ts` — Maps `ZodError`, `HttpError`, body-parser errors (`413`/`400`), and unhandled errors (`500`) to JSON responses.
- `api/src/middleware/rateLimit.ts` — `createLimiter` factory using `express-rate-limit` (1-minute window per IP).
- `api/src/routes/projects.ts` — `POST /projects` (generates `pk_...` key), `GET /projects` (with session counts), `PATCH /projects/:id` (name/origins).
- `api/src/routes/events.ts` — `POST /events/batch`: validates batch, checks project/origin, ensures session, and atomically writes `EventBatch`, `Event` rows, and session summary counters (returns `200` on duplicate `batchId`).
- `api/src/routes/sessions.ts` — `POST /sessions` (idempotent init), `GET /sessions` (paginated, date/project filtered), `GET /sessions/:id`, `GET /sessions/:id/replay` (chunked `rrweb` fetch + normalization), `GET /sessions/:id/events` (filtered timeline), and `POST|PATCH /sessions/:id/end`.
- `api/src/services/projectAuth.ts` — `authorizeProject` verifies `projectKey` (`401`) and enforces `allowedOrigins` (`403`) when configured.
- `api/src/services/sessionService.ts` — `ensureSession` upserts a session and verifies it belongs to the authorized project.
- `api/src/services/sessionView.ts` — `toSessionSummary` computes duration, `active`/`ended` status (90s window or explicit `/end`), and parsed client info.
- `api/src/services/userAgent.ts` — `parseUserAgent` regex-parses browser, OS, and device type.
- `api/src/services/replay.ts` — `normalizeRrwebEvents` drops leading incremental events before the first `FullSnapshot` (type `2`) and its preceding `Meta` (type `4`).

## `sdk/` — Browser Recording SDK (`@tracker/sdk`)
- `sdk/package.json`, `sdk/tsconfig.json` — `tsup` build config (ESM, CJS, DTS) with `rrweb` dependency.
- `sdk/src/index.ts` — `initTracker`: persists `sessionId` in `sessionStorage`, registers the session, records `rrweb` DOM events, clicks, throttled scrolls, SPA navigation (`pushState`, `replaceState`, `popstate`, `hashchange`), and flushes/ends on `pagehide` / `visibilitychange`.
- `sdk/src/queue.ts` — `EventQueue`: batches events by count, byte size, or interval; retries failed sends with exponential backoff (up to 60s) and `online` events; uses `navigator.sendBeacon` (`text/plain`) on unload.
- `sdk/src/outbox.ts` — IndexedDB (`tracker-outbox`) persistence for unsent batches with an in-memory `Map` fallback.
- `sdk/src/types.ts` — `TrackerEventType`, `TrackerEvent`, and `Batch` TypeScript interfaces.
- `sdk/src/util.ts` — `generateId` (UUID v4) and `estimateSize` (JSON string length).

## `dashboard/` — React Replay & Management UI
- `dashboard/package.json`, `dashboard/tsconfig.json`, `dashboard/vite.config.ts`, `dashboard/index.html` — Vite + React 18 app setup.
- `dashboard/src/main.tsx` — Mounts `BrowserRouter`, `ProjectProvider`, and `App`.
- `dashboard/src/App.tsx` — Top navigation bar, global project selector, and routes (`/projects`, `/sessions`, `/sessions/:id`).
- `dashboard/src/ProjectContext.tsx` — Context holding the project list and `localStorage`-persisted selected project ID.
- `dashboard/src/api.ts` — Typed `fetch` client and response interfaces for all API endpoints.
- `dashboard/src/format.ts` — Formatters for durations, `MM:SS` timeline offsets, date-times, and short URLs.
- `dashboard/src/rrweb-player.d.ts` — TypeScript module declaration for `rrweb-player`.
- `dashboard/src/styles.css` — Dashboard layout, table, badge, card, and timeline styles.
- `dashboard/src/pages/ProjectsPage.tsx` — Form to create projects and table listing projects with copyable `projectKey`s.
- `dashboard/src/pages/SessionsPage.tsx` — Cursor-paginated session list with date-range filtering.
- `dashboard/src/pages/SessionDetailPage.tsx` — Displays session metadata, `ReplayPlayer`, and `Timeline` with click-to-seek.
- `dashboard/src/components/ReplayPlayer.tsx` — Mounts/destroys `rrweb-player` and exposes a `seekRef` callback.
- `dashboard/src/components/Timeline.tsx` — Filterable (`navigation`, `click`, `scroll`) event list that seeks the replay player on click.

## `test-site/` — Demo Target App
- `test-site/package.json`, `test-site/tsconfig.json` — Vite config for the sample site on port `5174`.
- `test-site/index.html` — Demo page with SPA navigation buttons, text input, CTA button, and scrollable filler.
- `test-site/src/main.ts` — Initializes `@tracker/sdk` and wires `history.pushState` navigation buttons.

