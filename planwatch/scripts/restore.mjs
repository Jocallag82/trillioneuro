// Restores a backup made by scripts/backup.mjs into a migrated database.
//
// Recovery order (PowerShell):
//   1. $env:DATABASE_URL="postgres://…"; node scripts/migrate.mjs
//   2. $env:BACKUP_KEY="…"; node scripts/restore.mjs .\planwatch-backup-….pwbak
//   3. Re-load applications: $env:APP_URL="https://…"; $env:CRON_SECRET="…"; node scripts/ingest-cli.mjs 730
//   4. Run step 2 again: tracked applications and GDPR removals that point at applications
//      loaded in step 3 are attached on the second pass (it is safe to repeat).
// Existing rows are never overwritten (insert … on conflict do nothing).
import crypto from 'node:crypto';
import fs from 'node:fs';
import zlib from 'node:zlib';
import postgres from 'postgres';

const { DATABASE_URL: url, BACKUP_KEY: key } = process.env;
const file = process.argv[2];
if (!url || !key || !file) { console.error('Usage: DATABASE_URL=… BACKUP_KEY=… node scripts/restore.mjs <file.pwbak>'); process.exit(1); }

const raw = fs.readFileSync(file);
const nl = raw.indexOf(10);
const h = JSON.parse(raw.subarray(0, nl).toString());
if (h.format !== 'pwbak1') { console.error('Not a Planwatch backup file.'); process.exit(1); }
const dk = crypto.scryptSync(key, Buffer.from(h.salt, 'base64'), 32, { N: 32768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 });
const decipher = crypto.createDecipheriv('aes-256-gcm', dk, Buffer.from(h.iv, 'base64'));
decipher.setAuthTag(Buffer.from(h.tag, 'base64'));
let data;
try {
  data = JSON.parse(zlib.gunzipSync(Buffer.concat([decipher.update(raw.subarray(nl + 1)), decipher.final()])).toString());
} catch {
  console.error('Wrong BACKUP_KEY, or the file is damaged.');
  process.exit(1);
}

const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {}, connection: { search_path: 'planwatch,public' } });
const insert = async (tx, table, rows, conflict = 'do nothing') => {
  if (!rows?.length) return 0;
  let n = 0;
  for (let i = 0; i < rows.length; i += 500) n += (await tx`insert into ${tx(table)} ${tx(rows.slice(i, i + 500))} on conflict ${tx.unsafe(conflict)} returning 1`).length;
  return n;
};

try {
  const report = await sql.begin(async (tx) => {
    const r = {};
    // Council ids can differ between databases: map them by slug.
    for (const c of data.councils) await tx`insert into councils (name, slug, short_name, county) values (${c.name}, ${c.slug}, ${c.short_name ?? c.slug}, ${c.county ?? c.slug}) on conflict (slug) do nothing`;
    const now = new Map((await tx`select id, slug from councils`).map((c) => [c.slug, Number(c.id)]));
    const oldToNew = new Map(data.councils.map((c) => [Number(c.id), now.get(c.slug)]));
    r.plans = await insert(tx, 'plans', data.plans, '(code) do update set name = excluded.name, price_month_cents = excluded.price_month_cents, price_year_cents = excluded.price_year_cents, max_alerts = excluded.max_alerts, max_tracked = excluded.max_tracked, max_recipients = excluded.max_recipients, daily_digest = excluded.daily_digest, csv_export = excluded.csv_export, radius_alerts = excluded.radius_alerts');
    r.settings = await insert(tx, 'settings', data.settings, '(key) do update set value = excluded.value');
    r.users = await insert(tx, 'users', data.users);
    r.subscriptions = await insert(tx, 'subscriptions', data.subscriptions);
    r.checkout_sessions = await insert(tx, 'checkout_sessions', data.checkout_sessions);
    r.stripe_events = await insert(tx, 'stripe_events', data.stripe_events);
    // Alerts resume from now, so a restore never re-sends old matches.
    r.alerts = await insert(tx, 'alerts', data.alerts.map((a) => ({ ...a, council_ids: (a.council_ids || []).map((id) => oldToNew.get(Number(id))).filter(Boolean), matched_through: new Date() })));
    r.data_requests = await insert(tx, 'data_requests', data.data_requests);
    r.audit_events = await insert(tx, 'audit_events', data.audit_events);
    let tracked = 0, trackedMissing = 0, hidden = 0, hiddenMissing = 0;
    for (const t of data.tracked) {
      const [a] = await tx`select a.id, coalesce((select max(id) from application_events e where e.application_id = a.id), 0) last_event
                           from applications a join councils c on c.id = a.council_id where c.slug = ${t.council_slug} and a.app_number = ${t.app_number}`;
      if (!a) { trackedMissing++; continue; }
      tracked += (await tx`insert into tracked_applications (user_id, application_id, notified_through, created_at)
                           values (${t.user_id}, ${a.id}, ${a.last_event}, ${t.created_at}) on conflict do nothing returning 1`).length;
    }
    for (const x of data.hidden) {
      const u = await tx`update applications a set hidden_at = ${x.hidden_at}, hidden_reason = ${x.hidden_reason}
                         from councils c where c.id = a.council_id and c.slug = ${x.council_slug} and a.app_number = ${x.app_number} returning 1`;
      if (u.length) hidden++; else hiddenMissing++;
    }
    Object.assign(r, { tracked, trackedMissing, hidden, hiddenMissing });
    return r;
  });
  console.log(JSON.stringify({ ok: true, backup_created_at: data.created_at, restored: report }, null, 1));
  if (report.trackedMissing || report.hiddenMissing) console.log('Some tracked/hidden applications are not loaded yet: run the ingest, then run this restore again.');
} catch (e) {
  console.error('restore failed (nothing was changed):', e.message);
  process.exitCode = 1;
} finally {
  await sql.end();
}
