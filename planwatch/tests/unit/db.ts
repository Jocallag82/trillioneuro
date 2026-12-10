// Test database helpers: a fresh "planwatch" schema in the local test database for each suite.
import fs from 'node:fs';
import path from 'node:path';
import postgres from 'postgres';

export const TEST_DB = process.env.DATABASE_URL!;

export async function resetDb() {
  const sql = postgres(TEST_DB, { max: 1, onnotice: () => {} });
  await sql`drop schema if exists planwatch cascade`;
  await sql`create schema planwatch`;
  const dir = path.resolve(import.meta.dirname, '../../migrations');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) await sql.unsafe(fs.readFileSync(path.join(dir, f), 'utf8'));
  await sql.end();
}

export function testSql() {
  return postgres(TEST_DB, { max: 2, onnotice: () => {}, connection: { search_path: 'planwatch,public' }, types: { bigint: postgres.BigInt } });
}
