# Trillioneuro repo: growth and monetisation audit (December 2026)

Five products: trillioneuro.com, quadrillioneuro.com, ripestream.com, redteddytutor.com
(Vercel project `trillioneuro`) and rateme.ie (Vercel project `rateme-ie`). All data in
Supabase project `trillioneuro`. Checked 9 Dec 2026 from the live database, Supabase edge
logs, Vercel errors and billing, GitHub Actions and the code.

## 1. Verdict

**€0 revenue, almost no users. None of the five is close to earning.**

| Product | Revenue | Demand (all time) | State |
|---|---|---|---|
| trillioneuro.com | €0 (free by design, `payments_enabled=false`) | 0 accounts (`auth.users` = 0), 0 votes | Live, no demand |
| quadrillioneuro.com | €0 (nothing for sale) | 0 interests | Live calculator, no capture |
| ripestream.com | €0 | 3 sign-ups, **0 confirmed** | **Broken: confirmation email never sends** |
| redteddytutor.com | €0 (Plus not on sale) | 1 news sign-up (10 Oct), 0 accounts | Free activities live |
| rateme.ie | €0 (Founding €49.99/yr on sale) | 0 businesses, 0 reviews, 0 users | Live, empty |

- **Traffic:** in the last 24 h the Supabase edge log shows about 2 human visits across
  trillioneuro.com and ripestream.com; the rest are Meta crawlers. No Vercel Web Analytics on
  either project, so nothing better is readable.
- **Cost:** ~€0/day on Vercel for both projects. Idle products cost nothing.

## 2. Findings

### Broken (fix now)
- **RipeStream has never sent a confirmation email.** `rs-member` returns
  `503 SMTP credentials not in Vault` (pg_net responses, 13 Nov). Vault holds `rs_smtp_user`,
  `rs_admin_email`, `rs_from` but **no `rs_smtp_pass`**. Two people who joined (26 Oct, 13 Nov)
  are stuck at `mail_kind=confirm`; the admin "new join" alert comes from the same function, so
  you were never told either.
- **No off-site database backup.** The v-eco `Supabase backup` workflow, which backs up this
  project, has failed 10 of 10 runs (missing GitHub secrets, flagged on 7 Dec).

### Safety
- RedTeddyTutor AI tutor: sign-in required, per-minute and daily limits, 600-token cap,
  self-harm/suicide patterns checked before any model call. OK.
- RateMe AI reply drafts are off; $10/month budget. OK.
- Supabase security advisor: no ERROR findings. The anon-callable SECURITY DEFINER functions
  are the intended RPC entry points.
- **RateMe legal/GDPR requests notify nobody.** They only appear in `/admin/data-requests`.
  All 16 so far are SEO-agency spam filed as "legal removal" / "rectification" (the honeypot
  works; these are typed by humans), but a real GDPR request has a one-month deadline and would
  go unnoticed.

### Conversion and distribution
- trillioneuro.com: a "movement" with no sign-up in two months.
- RateMe: no supply. 0 businesses means nothing to review and no owner to sell to; no outreach
  has run (`outreach_campaigns` = 0). Google reviews, Trustpilot and Facebook are free and
  established; €49.99/yr has no pull without traffic.
- RedTeddyTutor: 29 free activities, nothing to buy, no audience channel.

## 3. Strategy

Stop spending time here; keep the cheap options alive.
- **RipeStream:** fix the mail (5 minutes, below), email the 3 people, then judge at day 90.
- **trillioneuro.com, quadrillioneuro.com, RedTeddyTutor:** freeze. No work until traffic exists.
- **RateMe:** your decision. Launch only if you will do outreach to Irish businesses (it needs
  supply before demand). Otherwise freeze.

## 4. Implementation plan (needs approval)

| # | Change | Why | Cost |
|---|---|---|---|
| 1 | RateMe: email you when a privacy/legal request arrives | GDPR one-month deadline | €0; one rateme-ie deploy |

Nothing else is worth building until there is demand.

## 5. Owner actions

1. **Supabase → Project `trillioneuro` → Vault → add secret `rs_smtp_pass`** (Gmail app
   password for the `rs_smtp_user` account). Then in the SQL editor run
   `select public.rs_member_mail_backlog();` to send the 2 stuck confirmation emails.
2. **Backups:** set GitHub secrets `SUPABASE_DB_URL` and `TRILLIONEURO_DB_URL` on
   `Jocallag82/v-eco`, then re-run "Supabase backup".
3. Close the 16 spam requests in rateme.ie `/admin/data-requests`.
4. Decide RateMe: launch with outreach, or freeze.

## 6. Kill criteria (day 90, about 9 March 2027)

- **RipeStream:** at least 20 confirmed members, else freeze.
- **RateMe:** at least 10 businesses and 1 paid membership, else freeze and let rateme.ie lapse.
- **trillioneuro.com, quadrillioneuro.com, RedTeddyTutor:** frozen now; revisit only if traffic
  appears. Consider letting the domains lapse at renewal.
