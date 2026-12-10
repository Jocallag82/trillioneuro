# Commercial launch plan

## Offer

**"Every new Irish planning application for your trade, in your inbox every morning."**

| Plan | Price | Limits | Against the market |
|---|---|---|---|
| Free | €0 | 1 weekly alert, 3 tracked applications | Beats PlanningAlerts.ie's €29/yr homeowner tier for most residents |
| Pro | €19/mo or €190/yr | 10 alerts, daily digests, CSV export, 2 extra recipients, 50 tracked | 35% under BuildLeads (€29/mo, weekly only) |
| Business | €49/mo or €490/yr | 100 alerts, 10 recipients per alert, 500 tracked | Self-serve alternative to quote-only CIS/BuildingInfo/Vizlegal |

Gap we fill (see [market research](MARKET-RESEARCH.md)): nobody sells self-serve, **daily**, trade-filtered, national alerts at SME prices.

## Who pays, in order of priority

1. **Solar PV, battery and heat-pump installers**: SEAI grants keep demand high; one job is worth €6k–€15k. Alert: *renewable-energy* or *extensions* + *new-homes* in their counties.
2. **Builders and extension contractors**: *extensions*, *new-homes*, *outbuildings* within 30 km.
3. **Architects, engineers, BER assessors, surveyors**: *housing-developments*, *commercial*, *change-of-use*.
4. **Suppliers** (kitchens, windows, flooring, wastewater systems): *new-homes*, *wastewater*.
5. **Developers, agents, land buyers**: minimum-units alerts (≥10 homes), decisions.
6. **Residents and community groups**: Free plan + tracking → word of mouth, links, local press.

## Acquisition (organic first; budget optional)

| Channel | How | Cost |
|---|---|---|
| Programmatic SEO | 31 council hubs, ~480 council×type pages (pages with <10 applications a year are noindexed), 16 type pages, ~76k application pages, guides, deadline calculator. Targets: "planning applications [county]", "[council] planning search", "how to object to planning permission", "planning application [ref]". Expect 3–6 months to traction. | €0 |
| Free plan as lead magnet | Every free user gets a Monday digest with an upgrade prompt for daily delivery | €0 |
| Direct outreach to installers/builders | Send a real, personalised sample ("12 extension applications in Kildare this month") via LinkedIn or company contact forms. Email only corporate addresses, one message, clear opt-out (ePrivacy rules: sole traders count as individuals). | Time |
| Communities | Answer planning questions on Boards.ie *Building & Planning* and self-build Facebook groups; link the objection guide and calculator | Time |
| Local press | "Free tool lists every planning application in [county]": regional papers and radio cover planning constantly | €0 |
| Paid test (optional, after SEO pages index) | Google Ads on "planning applications [county]" + "planning leads ireland", €10/day cap for 3 weeks; keep only if CAC < 2 months of Pro | ≤ €300 |

## 90-day plan

| Days | Goal | Done when |
|---|---|---|
| 0–7 | Go live | DEPLOY.md complete; live payment tested and refunded; sitemap submitted |
| 8–30 | First paying customers | 50 free sign-ups, 5 paid; 40 personalised samples sent to solar installers and builders in 5 counties |
| 31–60 | Prove retention | Churn < 5%; 15 paid; 3 guides added (appeals, exempted development, retention permission) |
| 61–90 | Scale what works | 30 paid (~€600 MRR); month archives + town pages shipped (SEO backlog below); decide on paid ads |

KPIs (weekly): sign-ups, free→paid conversion (target 3–5%), MRR, churn, Search Console clicks/impressions, digest delivery failures, job success rate (`/admin`).

## Unit economics

| Monthly cost | Launch | ~200 customers |
|---|---|---|
| Vercel (Pro, shared with your other projects) | €0 extra–€20 | €20–40 |
| Database (Supabase) | €0 (free) | €25 (Pro, backups/PITR) |
| Email (Resend) | €0 (100/day) | €20 |
| Domain (.ie) | ~€2.50 (€30/yr) | ~€2.50 |
| Stripe | ~1.5% + €0.25 per EU card payment, +0.7% Billing | same |
| **Total fixed** | **~€3–25** | **~€70–90** |

Break-even: 2 Pro subscribers. 100 Pro + 10 Business ≈ €2,390 MRR (an illustration, not a forecast).

## Before charging money (blocking)

1. **Data licence**: data.gov.ie shows CC BY 4.0 for the points dataset, but a Department changelog moved a related dataset to CC BY-SA 4.0 and a competitor cites CC BY-ND. Email the Department's open-data contact and keep their reply. BY and BY-SA are compatible with this service (attribution is shown on every page); BY-ND would need legal advice.
2. **Planning and Development Act 2024**: applications received from 26 Nov 2026 fall under new rules. Confirm the observation period and fee in the commencement regulations, then update `observationDeadline` in `src/lib/planning-dates.ts` if they changed (the site already labels deadlines as estimates under the 2000 Act rules).
3. **Legal entity**: set `OPERATOR_NAME`/`OPERATOR_ADDRESS`; register the business name with the CRO if trading as "Planwatch.ie" without a company (€20).
4. **GDPR**: write a one-page legitimate-interest assessment (public register data, addresses only, no applicant names, removal on request: all already built). Keep it with the privacy notice.
5. **VAT**: register when turnover nears the threshold; then switch on Stripe Tax (`STRIPE_AUTOMATIC_TAX=true`).

## SEO backlog (next, in order)

1. Month archive pages per council (`/planning-applications/[council]/archive/[yyyy-mm]`) so all ~76k application pages have stable internal links (today ~14% are linked from hubs).
2. Town pages (`/planning-applications/[council]/town/[town]`, indexed at ≥10 applications/12 months) and county hubs for Cork, Dublin and Galway.
3. Unique data on council×type pages (12-month count, grant rate, median decision time).
4. Open Graph images (site default + per council).
5. Longer objection guide (steps, sample letter, appeals).

## Risks

| Risk | Mitigation |
|---|---|
| Source dataset gaps (Cork City stale since Nov 2025; Dublin City months behind) | Council pages say so and point to the council's own search; alerts cover the other 29 councils daily |
| Source outage or format change | Daily freshness check emails you; ingest is resumable; fixture tests catch field changes |
| Competitor price cut | Daily delivery, national coverage and filters are the moat; annual plans lock in customers |
| Email deliverability | Verified domain (SPF/DKIM/DMARC), one-click unsubscribe, per-recipient opt-out, no attachments |
| Personal data complaints | Removal workflow (`/contact` → `/admin` hide), no applicant names, attribution and accuracy disclaimer on every page |
