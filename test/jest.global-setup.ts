import { execSync } from 'child_process';
import * as dotenv from 'dotenv';
import { resolve } from 'path';

/**
 * Runs once before all test suites (in a separate Node process).
 * Applies Prisma migrations to the test database so tables exist.
 */
export default async function globalSetup() {
  dotenv.config({ path: resolve(process.cwd(), '.env') });

  const testUrl = process.env.DATABASE_URL_TEST;
  if (!testUrl) {
    throw new Error('DATABASE_URL_TEST is not set in .env — cannot run tests without a test database.');
  }

  console.log('\n[test] Applying migrations to test database…');
  execSync('npx prisma migrate deploy', {
    env: { ...process.env, DATABASE_URL: testUrl },
    stdio: 'inherit',
  });
  console.log('[test] Migrations applied.\n');
}
