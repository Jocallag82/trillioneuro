# Operations runbook

Normal operation needs no one. You act only when an email from `[Planwatch ops]` arrives, a GDPR request comes in, or a check below fails.

## What runs, when

| When | What | Where to see it |
|---|---|---|
| Daily 05:40 UTC (Vercel Cron) | `ingest` → `council-feeds` → `match` → `digest` → `tracking` → `maintenance` → `freshness` | `/admin?tab=jobs` (each stage recorded in `planwatch.job_runs`) |
| Mondays (Irish time) | Weekly digests (Free plan and weekly alerts) | `/admin?tab=email` |
| Daily 03:23 UTC (GitHub Actions) | Encrypted backup, kept 35 days | repo → Actions → *Planwatch nightly backup* |
| Every change to `planwatch/` | CI: type-check, lint, 68 unit/integration tests, build, secret scan, 25 browser tests | repo → Actions → *Planwatch CI* |

Self-healing built in: ingest is idempotent and resumes from its offset; failed emails retry up to 3 times from the outbox; Stripe webhooks are idempotent (Stripe redelivers for 3 days); a failed digest/tracking run is picked up by the next day's run (nothing is marked sent until it is in the outbox).

## Alerts you may receive (max one per kind per 12 h)

| Email subject | Meaning | Action |
|---|---|---|
| `job ingest failed` | Source down or changed format | Open the dataset URL in `/admin?tab=data`. If the source is down, wait: the next run catches up (window is 180 days). If fields changed, update `SOURCE_FIELDS`/`normaliseFeature` in `src/lib/planning.ts` and add a fixture test. |
| `source data looks stale` | No new applications in 4 days | Check the [dataset page](https://data.gov.ie/dataset/national-planning-applications) (data owner: opendata@housing.gov.ie). Department delays happen around holidays. Nothing to fix in the app. |
| `job council-feeds failed` | Dublin City's weekly lists page or a list could not be fetched or read. "no records found … layout changed?" means three or more lists parsed empty | Open the [weekly lists page](https://www.dublincity.ie/planning-and-land-use/find-planning-application/weeks-planning-applications-and-decisions). If it is down, wait: lists not yet processed are picked up on the next run. If the Word layout changed, save one list locally (never commit it: it names applicants), reproduce with a synthetic copy in `tests/fixtures/dcc-list.mjs`, fix `src/lib/dcc-weekly.ts`. |
| `Dublin City weekly lists look stale` | The newest list processed ended more than 16 days ago | Check the page above for new lists or a new URL; set `DCC_LISTS_URL` if it moved. A `partial` council-feeds run means some list entries could not be read: see `detail` in `/admin?tab=jobs`. To pause the feed, set `COUNCIL_FEEDS=none` (Dublin City then reverts to the national dataset). |
| `job digest failed` / `job match failed` | Code or database error | Vercel → project → Logs (filter `job.`). Fix, push once; the next run sends everything still pending. |
| Privacy/removal request | Someone used `/contact` | See *GDPR* below. Reply within one month. |

Uptime: point a free monitor (UptimeRobot keyword check) at `/api/health` and alert on missing `"database":"ok"` or `"sync":"ok"`.

## Manual run

```powershell
$env:APP_URL="https://planwatch.ie"; $env:CRON_SECRET="<CRON_SECRET>"
curl.exe -s -H "Authorization: Bearer $env:CRON_SECRET" "$env:APP_URL/api/cron/daily"     # whole pipeline
npm run ingest -- 30                                                                      # just re-sync 30 days
```
Or use *Run pipeline now* in `/admin`.

## GDPR and removals

- **Remove an application page** (e.g. a home address someone objects to): `/admin?tab=data` → council slug (from the page URL) + application number → *Hide*. It disappears from pages, search, sitemaps, alerts and exports, survives re-syncs and is kept in backups. *Restore* undoes it.
- **Access request**: the user can download everything at `/dashboard/account` (JSON). For someone without an account: search the outbox/requests for their email in `/admin`.
- **Erasure**: users delete themselves at `/dashboard/account` (cancels Stripe first). For an emailed request, verify it came from the account address, cancel any subscription in Stripe, then run `delete from planwatch.users where email = '<address>';` in the Supabase SQL editor (everything else cascades). `/admin?tab=users` can suspend an account immediately (signs it out).
- Mark the request done in `/admin?tab=requests`.
- Applicant names are never downloaded or stored.

## Backups and restore {#restore}

Backups hold accounts, subscriptions, alerts, tracking, requests, audit log, settings and hidden-application flags. Applications are re-downloaded from the source.

Download the newest artifact from GitHub Actions (a `.zip` containing a `.pwbak`), then:

```powershell
cd planwatch
$env:DATABASE_URL="<session-pooler URL of the target database>"
npm run db:migrate
$env:BACKUP_KEY="<the passphrase>"
npm run restore -- .\planwatch-backup-2026-12-10T0323.pwbak
$env:APP_URL="https://planwatch.ie"; $env:CRON_SECRET="<CRON_SECRET>"
npm run ingest -- 730
npm run restore -- .\planwatch-backup-2026-12-10T0323.pwbak    # second pass attaches tracking + hidden flags
```

Restores never overwrite existing rows and never re-send old matches (alerts resume from the restore time). Tested locally: backup → wrong key rejected → restore → second pass attached tracked and hidden applications.

Supabase Pro ($25/mo) adds daily provider backups and point-in-time recovery: worth it once revenue passes ~€100/mo.

## Costs to watch

- **Vercel**: Functions and ISR writes grow with Google crawling ~76k application pages. Pages are cached 6 h (applications) to 1 h (hubs). If usage climbs, raise `revalidate` in `src/app/application/[council]/[ref]/page.tsx`.
- **Resend**: free tier is 100 emails/day. Watch usage in the Resend dashboard (`/admin?tab=email` lists the last 100 messages and failures); upgrade before the limit.
- **Database**: `/admin?tab=data` shows row counts. Retention: sessions/tokens expire; outbox 90 days; sent matches 180 days; job runs 90 days.

## Changing things safely

- Prices/limits: `planwatch.plans` table. Digest size and sync window: `planwatch.settings`.
- Schema: add `migrations/00N_name.sql`, run `npm run db:migrate` against production **before** pushing code that needs it.
- Deploy: push to `main` once per finished change; put `[skip deploy]` in commits that can wait (see repo `CLAUDE.md`).
