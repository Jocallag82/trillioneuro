# Deploying Planwatch.ie

Nothing here has been deployed. Every step below needs your accounts and your approval; commands are PowerShell.
Order matters: database → email → payments (test mode) → Vercel → backfill → checks → go-live switches.

## 1. Database (Supabase, free tier to start)

1. Create a **new** Supabase project, region **West EU (Ireland)**. Keep the database password offline.
2. Copy two connection strings from *Connect*:
   - **Transaction pooler** (port 6543) → `DATABASE_URL` for Vercel (the app sets `prepare: false`, so the pooler is safe).
   - **Session pooler / direct** (port 5432) → for migrations, backups and restores from your PC.
3. Apply the schema from your PC:
   ```powershell
   cd planwatch
   npm ci
   $env:DATABASE_URL="postgres://postgres.<ref>:<password>@aws-0-eu-west-1.pooler.supabase.com:5432/postgres"
   npm run db:migrate
   ```
4. Leave *API → Exposed schemas* as it is (`public` only). The app's tables live in the `planwatch` schema and must **not** be exposed through the Data API.

The daily job keeps a free project active (free projects pause after 7 idle days). Size: ~120 MB per 76k applications; budget ~60 MB a year.

## 2. Email (Resend)

1. Add the domain `planwatch.ie` in Resend and create the DNS records it shows (SPF, DKIM). Add a DMARC record: `_dmarc` TXT `v=DMARC1; p=none; rua=mailto:<your inbox>`.
2. Create an API key with **sending access only** → `RESEND_API_KEY`.
3. Free tier: 3,000 emails a month, 100 a day. Move to the $20 plan before daily digests pass ~80 a day.

## 3. Payments (Stripe, test mode first)

1. Stripe Dashboard → *Developers → API keys*: use the **test** secret key → `STRIPE_SECRET_KEY=sk_test_…`.
2. *Developers → Webhooks → Add endpoint*: `https://planwatch.ie/api/stripe/webhook`, events:
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `customer.subscription.paused`, `customer.subscription.resumed`, `invoice.paid`, `invoice.payment_succeeded`, `invoice.payment_failed`, `charge.refunded`, `charge.dispute.created`, `charge.dispute.closed`.
   Copy the signing secret → `STRIPE_WEBHOOK_SECRET`.
3. *Settings → Billing → Customer portal*: allow cancelling and updating payment methods.
4. Prices are created inline at checkout from the `planwatch.plans` table (no Stripe products to maintain). To change a price or limit, update that table in the Supabase SQL editor; existing subscribers keep their price.
5. Optional: Stripe Tax (+0.5% per transaction) → `STRIPE_AUTOMATIC_TAX=true`. Below the Irish VAT threshold you can leave it off; ask your accountant.

## 4. Vercel project

1. Vercel → *Add New → Project* → import this repository (`trillioneuro`) → **Root Directory: `planwatch`** → framework Next.js. Name it `planwatch-ie`.
2. Environment variables — **Production only** (never Preview: previews could carry live keys):

| Variable | Value |
|---|---|
| `DATABASE_URL` | transaction-pooler URL (port 6543) |
| `APP_URL` | `https://planwatch.ie` |
| `APP_ENV` | `production` |
| `APP_SECRET` | output of `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `CRON_SECRET` | another random value (same command) |
| `ALLOW_INDEXING` | `false` until go-live (step 7) |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | from step 3 |
| `STRIPE_AUTOMATIC_TAX` | `false` |
| `ALLOW_LIVE_PAYMENTS` | `false` until go-live |
| `RESEND_API_KEY` | from step 2 |
| `EMAIL_FROM` | `Planwatch.ie <alerts@planwatch.ie>` |
| `SUPPORT_EMAIL` | `hello@planwatch.ie` (must receive mail) |
| `ADMIN_ALERT_EMAIL` | your monitored inbox (ops failures, GDPR requests) |
| `OPERATOR_NAME`, `OPERATOR_ADDRESS` | the legal entity and address shown in the privacy notice and terms |

3. `vercel.json` already sets region `dub1`, the daily cron (`/api/cron/daily`, 05:40 UTC) and the ignored-build script (only `main` builds; docs/tests/scripts-only commits and `[skip deploy]` commits are skipped).
4. Domain: register `planwatch.ie` (any IEDR-accredited registrar, ~€30/yr) and add it to the project. Redirect `www` to the apex.
5. Vercel Pro is required for commercial use and for the 300-second cron function.

## 5. First deploy

Merge the branch to `main` once (one build). Then check:

```powershell
curl.exe -s https://planwatch.ie/api/health          # {"ok":true,...} (sync will say stale until step 6)
```

## 6. Load two years of applications (once)

```powershell
cd planwatch
$env:APP_URL="https://planwatch.ie"; $env:CRON_SECRET="<CRON_SECRET>"
npm run ingest -- 730        # ~76k applications in 1–3 resumable rounds, a few minutes
curl.exe -s https://planwatch.ie/api/health          # sync fresh
```

Then sign up on the site with your own email, confirm it, and make yourself admin:

```powershell
$env:DATABASE_URL="<session-pooler URL>"; node scripts/create-admin.mjs you@example.ie
```

## 7. Go-live switches (each needs a redeploy: Vercel → Deployments → Redeploy)

- [ ] **Legal**: `OPERATOR_NAME`/`OPERATOR_ADDRESS` set; data licence confirmed (see LAUNCH.md risks); Planning and Development Act 2024 observation period/fee checked.
- [ ] **Indexing**: `ALLOW_INDEXING=true` → redeploy → Google Search Console + Bing Webmaster: add the domain, submit `https://planwatch.ie/sitemap-index.xml`.
- [ ] **Live payments**: live `STRIPE_SECRET_KEY`, a live webhook endpoint (same events) and its secret, `ALLOW_LIVE_PAYMENTS=true` → redeploy → buy Pro yourself with a real card, check `/dashboard/billing`, then refund it from Stripe (access ends: that's expected).
- [ ] **Backups**: GitHub repo → *Settings → Secrets and variables → Actions*: `PLANWATCH_DATABASE_URL` (session-pooler URL) and `PLANWATCH_BACKUP_KEY` (long random passphrase, also stored in your password manager). Run *Actions → Planwatch nightly backup → Run workflow* once and check the artifact appears.
- [ ] **Monitoring**: free uptime check (e.g. UptimeRobot) on `https://planwatch.ie/api/health`, alerting your phone.

## Rollback

Vercel → Deployments → previous deployment → *Promote to Production* (instant, no rebuild). Database migrations are additive; never edit an applied migration — add a new file.
