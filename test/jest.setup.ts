import 'reflect-metadata';
import * as dotenv from 'dotenv';
import { resolve } from 'path';

dotenv.config({ path: resolve(process.cwd(), '.env') });

// Override DATABASE_URL with the test database for every test worker.
// Must run before any NestJS module is initialised (PrismaService reads this in its constructor).
if (process.env.DATABASE_URL_TEST) {
  process.env.DATABASE_URL = process.env.DATABASE_URL_TEST;
} else {
  throw new Error('DATABASE_URL_TEST is not set — tests would run against the production database.');
}
