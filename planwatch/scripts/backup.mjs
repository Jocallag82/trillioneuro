// Encrypted backup of everything that can't be re-downloaded from the national dataset:
// accounts, subscriptions, alerts, tracking, privacy requests, audit log, settings and
// GDPR removals (hidden applications). Applications themselves are re-ingested on restore.
//
// Usage (PowerShell):
//   $env:DATABASE_URL="postgres://…"; $env:BACKUP_KEY="<long random passphrase>"; node scripts/backup.mjs [out-dir]
// Output: planwatch-backup-YYYY-MM-DDTHHMM.pwbak (gzip + AES-256-GCM, key derived with scrypt).
// The repo is public: never store or upload a backup that isn't encrypted.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import postgres from 'postgres';

const { DATABASE_URL: url, BACKUP_KEY: key } = process.env;
if (!url || !key || key.length < 16) { console.error('DATABASE_URL and BACKUP_KEY (16+ characters) are required.'); process.exit(1); }
const outDir = process.argv[2] || '.';
const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {}, connection: { search_path: 'planwatch,public' } });

try {
  const data = {
    version: 1,
    created_at: new Date().toISOString(),
    councils: await sql`select id, slug, name, short_name, county from councils`,
    users: await sql`select * from users`,
    subscriptions: await sql`select * from subscriptions`,
    checkout_sessions: await sql`select * from checkout_sessions`,
    stripe_events: await sql`select id, type, received_at, processed_at, error from stripe_events`,
    alerts: await sql`select * from alerts`,
    tracked: await sql`select t.user_id, c.slug council_slug, a.app_number, t.created_at
                       from tracked_applications t join applications a on a.id = t.application_id join councils c on c.id = a.council_id`,
    hidden: await sql`select c.slug council_slug, a.app_number, a.hidden_at, a.hidden_reason
                      from applications a join councils c on c.id = a.council_id where a.hidden_at is not null`,
    data_requests: await sql`select * from data_requests`,
    audit_events: await sql`select * from audit_events where created_at > now() - interval '400 days'`,
    plans: await sql`select * from plans`,
    settings: await sql`select * from settings`,
  };
  const plain = zlib.gzipSync(Buffer.from(JSON.stringify(data, (_k, v) => (typeof v === 'bigint' ? v.toString() : v))));
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
  const dk = crypto.scryptSync(key, salt, 32, { N: 32768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 });
  const cipher = crypto.createCipheriv('aes-256-gcm', dk, iv);
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  const header = Buffer.from(JSON.stringify({ format: 'pwbak1', salt: salt.toString('base64'), iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64') }) + '\n');
  const file = path.join(outDir, `planwatch-backup-${new Date().toISOString().slice(0, 16).replace(':', '')}.pwbak`);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(file, Buffer.concat([header, body]));
  const counts = Object.fromEntries(Object.entries(data).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, v.length]));
  console.log(JSON.stringify({ ok: true, file, bytes: header.length + body.length, counts }));
} catch (e) {
  console.error('backup failed:', e.message);
  process.exitCode = 1;
} finally {
  await sql.end();
}
