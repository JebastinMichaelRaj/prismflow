import { connectDB, disconnectDB } from '../config/db';
import { env, isProd } from '../config/env';
import { DEMO_ACCOUNTS, seedDatabase } from './seedData';

async function main() {
  if (isProd && process.env.ALLOW_SEED_IN_PRODUCTION !== 'yes') {
    console.error('Refusing to seed (and wipe) a production database. Set ALLOW_SEED_IN_PRODUCTION=yes to override.');
    process.exit(1);
  }
  await connectDB();
  const { tickets } = await seedDatabase({ reset: true });
  console.log(`\nSeeded ${DEMO_ACCOUNTS.length} users and ${tickets} tickets.\n`);
  console.log('Demo logins (local development only):');
  for (const a of DEMO_ACCOUNTS) console.log(`  ${a.role.padEnd(7)} ${a.email.padEnd(34)} ${env.SEED_PASSWORD}`);
  await disconnectDB();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
