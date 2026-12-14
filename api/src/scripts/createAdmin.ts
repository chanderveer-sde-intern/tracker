import 'dotenv/config';
import { prisma } from '../db';
import { hashPassword } from '../services/password';

// Usage (from the api folder):  npm run create-admin -- you@company.com "a-long-password"
async function main() {
  const [emailArg, passwordArg] = process.argv.slice(2);
  const email = (emailArg ?? process.env.ADMIN_EMAIL ?? '').trim().toLowerCase();
  const password = passwordArg ?? process.env.ADMIN_PASSWORD ?? '';

  if (!email.includes('@') || password.length < 10) {
    console.error('Usage: npm run create-admin -- <email> <password, at least 10 characters>');
    process.exit(1);
  }

  const passwordHash = await hashPassword(password);
  await prisma.adminUser.upsert({
    where: { email },
    update: { passwordHash },
    create: { email, passwordHash },
  });
  console.log(`Admin ready: ${email}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());

