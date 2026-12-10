import { execSync } from 'node:child_process';
import postgres from 'postgres';
import { E2E_DB } from '../../playwright.config';

export default async function globalSetup() {
  if (!/@(localhost|127\.0\.0\.1)[:/]/.test(E2E_DB)) throw new Error('E2E tests only run against a local database');
  const sql = postgres(E2E_DB, { max: 1, onnotice: () => {} });
  await sql`drop schema if exists planwatch cascade`;
  await sql.end();
  execSync('node scripts/migrate.mjs', { env: { ...process.env, DATABASE_URL: E2E_DB }, stdio: 'inherit' });
}
