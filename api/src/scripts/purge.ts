import 'dotenv/config';
import { config } from '../config';
import { prisma } from '../db';
import { deleteSessions } from '../services/deletion';

// Removes sessions with no activity for RETENTION_DAYS (default 30), with their events and screenshots.
// Usage (from the api folder):  npm run purge            (really deletes)
//                               npm run purge -- --dry-run   (only counts)
async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const cutoff = new Date(Date.now() - config.retentionDays * 24 * 60 * 60 * 1000);
  const where = { updatedAt: { lt: cutoff } };

  const total = await prisma.session.count({ where });
  console.log(`${total} session(s) with no activity since ${cutoff.toISOString()}`);
  if (dryRun || total === 0) return;

  let sessions = 0;
  let files = 0;
  for (;;) {
    const batch = await prisma.session.findMany({ where, select: { id: true }, take: 200 });
    if (batch.length === 0) break;
    const result = await deleteSessions(batch.map((s) => s.id));
    sessions += result.sessions;
    files += result.files;
  }
  console.log(`Deleted ${sessions} session(s) and ${files} screenshot file(s).`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
