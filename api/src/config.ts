import path from 'path';

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(`Missing required environment variable ${name}. See api/.env.example`);
    process.exit(1);
  }
  return value;
}

const isProd = process.env.NODE_ENV === 'production';
const jwtSecret = required('JWT_SECRET');
if (jwtSecret.length < 32) {
  console.error('JWT_SECRET must be at least 32 characters long.');
  process.exit(1);
}
if (isProd && jwtSecret.startsWith('change-me')) {
  console.error('JWT_SECRET is still the placeholder value. Generate a real one.');
  process.exit(1);
}

const list = (value: string | undefined, fallback: string) =>
  (value ?? fallback)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

export const config = {
  isProd,
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '8h',
  dashboardOrigins: list(process.env.DASHBOARD_ORIGINS, 'http://localhost:5173'),
  requireOriginAllowlist: process.env.REQUIRE_ORIGIN_ALLOWLIST
    ? process.env.REQUIRE_ORIGIN_ALLOWLIST === 'true'
    : isProd,
  storageDir: path.resolve(process.env.STORAGE_DIR ?? './storage'),
  screenshotMaxBytes: Number(process.env.SCREENSHOT_MAX_BYTES ?? 1_500_000),
  screenshotBodyLimit: process.env.SCREENSHOT_BODY_LIMIT ?? '3mb',
  maxScreenshotsPerSession: Number(process.env.MAX_SCREENSHOTS_PER_SESSION ?? 50),
  retentionDays: Number(process.env.RETENTION_DAYS ?? 30),
};
