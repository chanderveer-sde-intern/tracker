# Session replay tracker

Records what visitors do on a website (clicks, scrolling, page changes and the page itself), stores it, and lets you replay each visit from a dashboard.

| Folder | What it is |
|---|---|
| `sdk/` | The library a website installs. Records and delivers events, applies privacy rules. |
| `api/` | Express API with PostgreSQL (Prisma). Validates, stores and serves the data. |
| `dashboard/` | React admin app: login, projects, sessions, timeline, screenshots, replay player. |
| `test-site/` | A demo website that installs the SDK. |
| `docs/` | Architecture, SDK guide, deployment, testing, privacy, limitations, OpenAPI. |
| `tests/`, `scripts/` | Automated tests and helper scripts. |

See `docs/ARCHITECTURE.md` for diagrams (components, request flow, ER diagram).

## Quick start (local, no Docker)

Requirements: Node.js 20+, PostgreSQL 16, Git Bash on Windows.

```bash
npm install

# 1. database
#    create an empty database named "tracker" in PostgreSQL (pgAdmin, or: psql -U postgres -c "CREATE DATABASE tracker;")
cp api/.env.example api/.env
#    edit api/.env: set your DATABASE_URL password and a JWT_SECRET:
#    node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
cd api
npx prisma migrate dev
npm run create-admin -- you@company.com "a-long-password"
cd ..

# 2. build the SDK once (the test site imports it)
npm run build:sdk

# 3. run (three terminals)
npm run dev:api          # http://localhost:4000   (API docs: http://localhost:4000/docs)
npm run dev:dashboard    # http://localhost:5173
npm run dev:site         # http://localhost:5174
```

Then:
1. Log in to the dashboard and create a project; copy its `pk_...` key.
2. Create `test-site/.env` with `VITE_PROJECT_KEY=pk_yourkey` and restart `npm run dev:site`.
3. Open `http://localhost:5174`, click around, wait about 10 seconds.
4. In the dashboard open **Sessions**, pick the newest one and press play.

## Commands

| Command | Does |
|---|---|
| `npm run dev:api`, `dev:dashboard`, `dev:site` | Start a part in development mode |
| `npm run dev:sdk` | Rebuild the SDK on every change |
| `npm run build:sdk`, `build:api`, `build:dashboard` | Production builds |
| `npm test` | SDK and API tests (`test:sdk`, `test:api`) |
| `npm run typecheck` | TypeScript checks of all packages |
| `npm run lint`, `npm run format` | ESLint and Prettier |
| `bash check.sh` | Quick API smoke test |
| `cd api && npm run create-admin -- <email> <password>` | Create or reset an admin |
| `cd api && npm run purge` | Delete sessions older than `RETENTION_DAYS` (`-- --dry-run` to preview) |

## Using the SDK in a website

```ts
import { initTracker } from '@tracker/sdk';
initTracker({ projectKey: 'pk_...', endpoint: 'https://api.example.com' });
```

Full guide with options, privacy rules, screenshots and consent: `docs/SDK.md`.

## Configuration (`api/.env`)

See `api/.env.example`; every setting is listed there with a comment. The API will not start without `JWT_SECRET`.

## More documentation

| File | Topic |
|---|---|
| `docs/ARCHITECTURE.md` | Diagrams and design decisions |
| `docs/SDK.md` | Installing and configuring the SDK |
| `docs/openapi.yaml` | API description (Swagger UI at `/docs`) |
| `docs/PRIVACY.md` | What is collected, masking, consent, retention, deletion |
| `docs/DEPLOYMENT.md` | Running it on a server without Docker |
| `docs/TESTING.md` | Automated tests and manual drills |
| `docs/KNOWN_LIMITATIONS.md` | What it does not do yet |
| `docs/DEMO_SCRIPT.md` | Script for the demo recording |

## Troubleshooting

| Problem | Fix |
|---|---|
| API exits with "Missing required environment variable JWT_SECRET" | Add it to `api/.env` |
| Test site cannot find `@tracker/sdk` | `npm run build:sdk` |
| `401` from `/sessions` in the browser console | Wrong `VITE_PROJECT_KEY`; restart the test site after editing `.env` |
| `403` from `/sessions` | The site's address is not in the project's allowed origins |
| Prisma `EPERM` error on Windows | Stop the API before running `prisma migrate` or `generate` |
| Blank replay player | `cd dashboard && npx vite --force` |
