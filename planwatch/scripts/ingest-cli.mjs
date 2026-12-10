// Runs (or resumes) a backfill through the deployed app's ingest endpoint until it is done.
// PowerShell: $env:APP_URL="https://planwatch.ie"; $env:CRON_SECRET="…"; node scripts/ingest-cli.mjs 730
// Each call works for up to ~4 minutes and returns the next offset; this loops until done.
const base = (process.env.APP_URL || 'http://localhost:3300').replace(/\/$/, '');
const secret = process.env.CRON_SECRET;
const days = Number(process.argv[2] || 730);
if (!secret) { console.error('CRON_SECRET is required.'); process.exit(1); }
let offset = Number(process.argv[3] || 0);
for (let round = 1; round <= 100; round++) {
  const r = await fetch(`${base}/api/cron/ingest?days=${days}&offset=${offset}`, { headers: { Authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(330_000) });
  const body = await r.json().catch(() => ({}));
  if (!r.ok || !body.ok) { console.error(`round ${round} failed (HTTP ${r.status}):`, JSON.stringify(body).slice(0, 500)); process.exit(1); }
  const res = body.result ?? {};
  console.log(`round ${round}: fetched ${res.fetched}, inserted ${res.inserted}, updated ${res.updated}, next offset ${res.nextOffset}, done ${res.done}`);
  if (res.done) break;
  offset = res.nextOffset;
}
