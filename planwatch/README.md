# Planwatch.ie

Every new planning application in Ireland, searchable, and delivered by email as filtered alerts.
Self-serve subscriptions (Free / Pro €19 / Business €49 a month). Runs unattended: one daily job
downloads the national dataset and Dublin City Council's weekly lists, matches alerts, sends digests and checks its own health.

- **Data:** Department of Housing national planning applications dataset (ArcGIS FeatureServer, CC BY 4.0, refreshed by the Department at least weekly; synced daily), plus Dublin City Council's statutory weekly planning lists (Word files on dublincity.ie, re-usable under the national PSI licence, CC BY 4.0), because Dublin City's national records stop at July 2026. Applicant names in the lists are discarded while parsing. No paid APIs.
- **Stack:** Next.js 16 (App Router) on Vercel, Postgres (schema `planwatch`, Supabase or Neon), Stripe Checkout + webhooks, Resend email.
- **Docs:** [deploy](docs/DEPLOY.md) · [operations runbook](docs/OPERATIONS.md) · [launch plan](docs/LAUNCH.md) · [market research](docs/MARKET-RESEARCH.md)

## What it does

| Area | Where |
|---|---|
| Daily pipeline: ingest → council feeds → match → digests → tracking emails → housekeeping → freshness check | `src/lib/jobs.ts`, `/api/cron/daily` (Vercel Cron 05:40 UTC) |
| Ingest (incremental window, idempotent, resumable, change events) | `src/lib/ingest.ts` |
| Dublin City weekly lists: reads new lists once (`planwatch.source_documents`), enriches national rows without overwriting them, status only moves forward | `src/lib/dcc-weekly.ts`, `src/lib/docx.ts` |
| Classification (16 development types), deadline estimate, alert matching | `src/lib/planning.ts`, `src/lib/planning-dates.ts` |
| Alerts (councils, types, keywords, exclusions, units, floor area, radius), digests, tracking | `src/lib/alerts.ts`, `src/lib/digest.ts` |
| Accounts (scrypt, hashed session tokens, email verification, reset, rate limits) | `src/lib/auth*.ts`, `src/lib/security.ts` |
| Billing (Checkout, portal, idempotent webhooks, grace period, refunds/disputes) | `src/lib/billing*.ts`, `/api/stripe/webhook` |
| SEO: 31 council pages, ~500 council×type pages (thin ones noindexed), 16 type pages, ~76k application pages, sitemaps, JSON-LD | `src/app/planning-applications`, `src/app/application`, `src/app/sitemap.ts` |
| Admin (KPIs/MRR, jobs, users, GDPR requests, hide applications, outbox) | `/admin` |
| GDPR: data export, account deletion, removal requests, one-click unsubscribe | `/api/account/export`, `/dashboard/account`, `/contact`, `/api/unsubscribe` |

## Local development (Windows, PowerShell)

Needs Node.js 22+ and PostgreSQL 16 (installer from postgresql.org, or Docker Desktop).

```powershell
cd planwatch
npm ci
# One-off: create a database and role (psql ships with PostgreSQL)
psql -U postgres -c "create role planwatch login superuser password 'planwatch';"
psql -U postgres -c "create database planwatch_dev owner planwatch;"
psql -U postgres -c "create database planwatch_test owner planwatch;"
psql -U postgres -c "create database planwatch_e2e owner planwatch;"

# .env.local (never committed)
@"
DATABASE_URL=postgres://planwatch:planwatch@localhost:5432/planwatch_dev
APP_URL=http://localhost:3300
APP_ENV=development
APP_SECRET=local-dev-secret-0123456789abcdef
CRON_SECRET=local-cron-secret
"@ | Set-Content .env.local

$env:DATABASE_URL="postgres://planwatch:planwatch@localhost:5432/planwatch_dev"
npm run db:migrate
npm run db:seed:dev          # test logins: admin@test.planwatch.local / admin-password-123 (and pro@, free@)
npm run dev                  # http://localhost:3300

# In a second PowerShell window: load 90 days of real applications (~10k rows, ~20 s)
$env:APP_URL="http://localhost:3300"; $env:CRON_SECRET="local-cron-secret"; npm run ingest -- 90
```

Without `RESEND_API_KEY`, emails are not sent: they are stored in `planwatch.email_outbox` (visible in `/admin?tab=email`), so you can follow verification links locally.

## Tests

```powershell
npm run typecheck; npm run lint
npm run test:unit                    # 55 unit + database integration tests (uses planwatch_test)
npm run build
$env:PW_CHROMIUM_PATH=""            # optional: path to an installed Chromium
npx playwright install chromium      # once
npm run test:e2e -- --trace off      # 24 browser tests against the production build (uses planwatch_e2e + a mock data source)
npm run check:secrets                # fails if a secret reaches the browser bundle
```

CI runs all of the above on every change to `planwatch/` (`.github/workflows/planwatch.yml`).

## Scripts

| Command | Purpose |
|---|---|
| `npm run db:migrate` | Apply `migrations/*.sql` once each |
| `npm run ingest -- <days>` | Backfill/resume through the app's ingest endpoint (needs `APP_URL`, `CRON_SECRET`) |
| `npm run backup -- <dir>` | Encrypted backup (needs `DATABASE_URL`, `BACKUP_KEY`) |
| `npm run restore -- <file>` | Restore a backup (see [operations](docs/OPERATIONS.md#restore)) |
| `node scripts/create-admin.mjs you@example.ie` | Make a verified account an admin |
