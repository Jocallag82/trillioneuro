// Seeds CLEARLY LABELLED test accounts into a LOCAL database only (refuses anything else).
// PowerShell: $env:DATABASE_URL="postgres://planwatch:planwatch@localhost:5432/planwatch_dev"; node scripts/seed-dev.mjs
// Then load real planning data: start the app and run  node scripts/ingest-cli.mjs 90
import crypto from 'node:crypto';
import postgres from 'postgres';

const url = process.env.DATABASE_URL;
if (!url) { console.error('DATABASE_URL required'); process.exit(1); }
const host = new URL(url).hostname;
if (!['localhost', '127.0.0.1', '::1'].includes(host) || process.env.APP_ENV === 'production') {
  console.error(`Refusing to seed test accounts into ${host} (APP_ENV=${process.env.APP_ENV}).`);
  process.exit(1);
}
const sql = postgres(url, { max: 1, onnotice: () => {}, connection: { search_path: 'planwatch,public' } });
const scrypt = (pw) => {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(pw.normalize('NFKC'), salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return `scrypt$16384$8$1$${salt.toString('base64')}$${key.toString('base64')}`;
};
const user = async (email, pw, role = 'user') => (await sql`
  insert into users (email, password_hash, display_name, role, email_verified_at) values (${email}, ${scrypt(pw)}, ${email.split('@')[0]}, ${role}, now())
  on conflict (email) do update set role = excluded.role returning id`)[0].id;

await user('admin@test.planwatch.local', 'admin-password-123', 'admin');
const pro = await user('pro@test.planwatch.local', 'pro-password-123');
await user('free@test.planwatch.local', 'free-password-123');
await sql`insert into subscriptions (user_id, plan_code, status, current_period_end) select ${pro}, 'pro', 'active', now() + interval '30 days'
          where not exists (select 1 from subscriptions where user_id = ${pro})`;
console.log('Seeded: admin@test.planwatch.local / admin-password-123, pro@test.planwatch.local / pro-password-123 (Pro), free@test.planwatch.local / free-password-123');
await sql.end();
