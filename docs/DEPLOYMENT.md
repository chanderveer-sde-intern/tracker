# Deployment (without Docker)

Three things run: the API (Node), the dashboard (static files) and PostgreSQL. The SDK is installed into the websites you track.

## Requirements
- Node.js 20 or newer
- PostgreSQL 16 (managed service or your own)
- A domain name with HTTPS for the API and the dashboard (browsers refuse mixed http/https)
- A reverse proxy for HTTPS (Caddy is the simplest; nginx works too)

## 1. Get the code and install

```bash
git clone <your repository> tracker
cd tracker
npm ci
```

## 2. Configure the API (`api/.env`)

```
NODE_ENV=production
DATABASE_URL="postgresql://USER:PASSWORD@HOST:5432/tracker?schema=public"
PORT=4000
JWT_SECRET=<48+ random characters: node -e "console.log(require('crypto').randomBytes(48).toString('hex'))">
DASHBOARD_ORIGINS=https://app.example.com
TRUST_PROXY=1
STORAGE_DIR=/var/lib/tracker/screenshots
RETENTION_DAYS=30
```

In production:
- Every project must list its **allowed origins** (empty is refused).
- The API refuses to start with the placeholder `JWT_SECRET`.
- `TRUST_PROXY=1` makes rate limits use the real visitor IP instead of the proxy's.
- `/docs` is off unless `ENABLE_API_DOCS=true`.

## 3. Database

```bash
cd api
npx prisma migrate deploy        # applies existing migrations; never use "migrate dev" in production
npm run create-admin -- you@company.com "a-long-password"
cd ..
```

## 4. Build

```bash
npm run build:sdk
npm run typecheck                # fix any reported type errors first
npm run build:api                # compiles to api/dist
VITE_API_URL=https://api.example.com npm run build:dashboard   # static files in dashboard/dist
```

If `build:api` reports type errors you cannot fix right away, the API also runs without compiling:
`cd api && NODE_ENV=production npx tsx src/index.ts`.

## 5. Run the API and keep it running

Linux (PM2):
```bash
npm install -g pm2
cd api && pm2 start dist/index.js --name tracker-api
pm2 save && pm2 startup
```
Windows: run `node dist/index.js` as a service with NSSM, or from Task Scheduler "at startup".

## 6. HTTPS in front (Caddy example)

```
api.example.com {
  reverse_proxy localhost:4000
}
app.example.com {
  root * /srv/tracker/dashboard/dist
  try_files {path} /index.html
  file_server
}
```

## 7. Verify

```bash
node scripts/verify-deploy.mjs https://api.example.com https://app.example.com
```
It checks `/health`, that admin routes are locked, the security headers and the CORS policy. Then:

```bash
curl https://api.example.com/health        # {"status":"ok", ...}
```

Log in to the dashboard, create a project with its allowed origins, install the SDK in a website, and confirm a session appears.

## 8. Operations
- **Backups:** the PostgreSQL database and the screenshot folder (`STORAGE_DIR`).
- **Retention:** schedule `npm run purge` in the `api` folder every day (cron, or Windows Task Scheduler).
- **Logs:** the API writes JSON lines to the console; capture them with PM2, the service manager or your log tool.
- **Updating:** `git pull`, `npm ci`, `npx prisma migrate deploy`, rebuild, restart.

## Production checklist
- [ ] `NODE_ENV=production`, real `JWT_SECRET`
- [ ] HTTPS on both addresses
- [ ] `DASHBOARD_ORIGINS` is exactly the dashboard's address
- [ ] Every project has allowed origins
- [ ] `TRUST_PROXY` set when behind a proxy
- [ ] Database and screenshot folder backed up
- [ ] `npm run purge` scheduled
- [ ] `scripts/verify-deploy.mjs` passes

## Screenshot storage (ImageKit)

Many hosting platforms wipe the local disk on every restart, so use ImageKit in production:

```
STORAGE_DRIVER=imagekit
IMAGEKIT_PRIVATE_KEY=private_...
IMAGEKIT_URL_ENDPOINT=https://ik.imagekit.io/your_imagekit_id
IMAGEKIT_FOLDER=/tracker-screenshots
```

The API refuses to start if ImageKit is selected and the two keys are missing. Screenshots saved earlier in the local folder keep working.
