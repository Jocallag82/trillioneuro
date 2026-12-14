import { test, expect, type Page } from '@playwright/test';
import { BASE, db, emailBody, linkIn, runCron, sendWebhook } from './helpers';

test.describe.configure({ mode: 'serial' });

const email = `buyer-${Date.now()}@example.com`;
const password = 'correct horse battery staple';
let userId = '';
let alertId = '';
let page: Page; // one browser session for the whole journey
// Weekly digests go out on Mondays, Irish time (see isWeeklyDay in src/lib/digest.ts).
const isDublinMonday = () => new Intl.DateTimeFormat('en-IE', { timeZone: 'Europe/Dublin', weekday: 'short' }).format(new Date()) === 'Mon';

test.beforeAll(async ({ browser }) => { page = await browser.newPage({ baseURL: BASE }); });
test.afterAll(async () => { await page.close(); });

test('register and verify email', async () => {
  await page.goto('/register');
  await page.getByLabel('Your name').fill('Aoife Builder');
  await page.getByLabel(/Company/).fill('Aoife Builders Ltd');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('checkbox', { name: /I agree to the/ }).check();
  await page.waitForTimeout(2600); // the form rejects sub-2.5s bot submissions
  await page.getByRole('button', { name: 'Create free account' }).click();
  await page.waitForURL(/\/verify-email/);
  const link = linkIn(await emailBody(email, 'verify_email'));
  expect(link).toMatch(/^\/verify-email\?token=/);
  await page.goto(link);
  await page.getByRole('button', { name: 'Confirm my email' }).click();
  await page.waitForURL(/\/dashboard/);
  const [u] = await db`select id::text, email_verified_at from users where email = ${email}`;
  expect(u.email_verified_at).not.toBeNull();
  userId = u.id;
});

test('create an alert with a live preview, limited by the free plan', async () => {
  await page.goto('/dashboard/alerts/new');
  // Daily digests are a paid feature.
  await expect(page.getByRole('radio', { name: /Daily/ })).toBeDisabled();
  await page.getByLabel('Alert name').fill('Galway dwellings');
  await page.getByRole('checkbox', { name: 'Galway County', exact: true }).check();
  await page.getByLabel('Must mention any of').fill('dwelling*, house');
  await page.getByRole('button', { name: 'Create alert' }).click();
  await page.waitForURL(/\/dashboard\/alerts\/[0-9a-f-]{36}\?created=1/);
  alertId = page.url().match(/alerts\/([0-9a-f-]{36})/)![1];
  await expect(page.getByLabel('Alert name')).toHaveValue('Galway dwellings');
  await expect(page.getByText('applications would have matched')).toBeVisible();
  const [{ n }] = await db`select count(*)::int n from applications a join councils c on c.id = a.council_id where c.slug = 'galway-county' and a.description ~* '(dwelling|\\mhouse\\M)'`;
  expect(n).toBeGreaterThan(0);
  // Free plan: one alert, no CSV export.
  await page.goto('/dashboard/alerts/new');
  await expect(page.getByText('Your Free plan includes 1 alert')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Create alert' })).toHaveCount(0);
  expect((await page.request.get(`/api/export/${alertId}`)).status()).toBe(403);
});

test('new applications are matched to the alert', async ({ request }) => {
  // Pretend the alert existed before today's applications arrived.
  await db`update alerts set matched_through = now() - interval '1 day' where id = ${alertId}`;
  const mondayBefore = isDublinMonday();
  await runCron(request);
  const [{ n, unsent }] = await db`select count(*)::int n, (count(*) filter (where sent_at is null))::int unsent from alert_matches where alert_id = ${alertId}`;
  expect(n).toBeGreaterThan(0);
  // A free alert is weekly: its matches wait for Monday's digest, or go out in this run if today is Monday.
  if (mondayBefore === isDublinMonday()) expect(unsent).toBe(mondayBefore ? 0 : n);
});

test('track an application from its public page', async () => {
  const [a] = await db`select c.slug, a.slug app, a.app_number from applications a join councils c on c.id = a.council_id order by a.id limit 1`;
  await page.goto(`/application/${a.slug}/${a.app}`);
  await page.getByRole('button', { name: 'Track it — free' }).click();
  await page.waitForURL(/\/dashboard\/tracked/);
  await expect(page.getByText(a.app_number).first()).toBeVisible();
});

test('a signed Stripe webhook upgrades the account; forged ones are rejected', async ({ request }) => {
  await db`insert into checkout_sessions (stripe_session_id, user_id, plan_code, billing_interval) values ('cs_e2e_1', ${userId}, 'pro', 'month')`;
  const event = { id: 'evt_e2e_1', type: 'checkout.session.completed', created: Math.floor(Date.now() / 1000), data: { object: {
    id: 'cs_e2e_1', mode: 'subscription', payment_status: 'paid', subscription: 'sub_e2e_1', customer: 'cus_e2e_1', amount_total: 1900, currency: 'eur',
    metadata: { user_id: userId, plan_code: 'pro' } } } };
  expect((await sendWebhook(request, event, 'whsec_wrong_secret')).status()).toBe(400);
  expect((await request.post('/api/stripe/webhook', { data: JSON.stringify(event), headers: { 'content-type': 'application/json' } })).status()).toBe(400);
  expect((await sendWebhook(request, event)).status()).toBe(200);
  expect((await sendWebhook(request, event)).status()).toBe(200); // redelivery is harmless
  await page.goto('/dashboard/billing');
  await expect(page.getByText('Current plan:')).toContainText('pro');
  expect(await emailBody(email, 'welcome_paid')).toContain('Thanks for subscribing to Planwatch Pro');
  const [{ welcome }] = await db`select count(*)::int welcome from email_outbox where to_email = ${email} and template = 'welcome_paid'`;
  expect(welcome).toBe(1);
});

test('paid features: CSV export and daily digests', async ({ request }) => {
  const csv = await page.request.get(`/api/export/${alertId}`);
  expect(csv.status()).toBe(200);
  expect(csv.headers()['content-type']).toContain('text/csv');
  const body = await csv.text();
  expect(body.split('\n')[0]).toContain('reference');
  expect(body.split('\n').length).toBeGreaterThan(2);

  await page.goto(`/dashboard/alerts/${alertId}`);
  await page.getByRole('radio', { name: /Daily/ }).check();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.waitForURL(/saved=1/);
  // Matches waiting for the next digest (on a Monday the weekly run above has already sent them).
  await db`update alert_matches set sent_at = null where alert_id = ${alertId}`;
  const [{ before }] = await db`select count(*)::int before from email_outbox where to_email = ${email} and template = 'digest'`;
  await runCron(request);
  const [{ after }] = await db`select count(*)::int after from email_outbox where to_email = ${email} and template = 'digest'`;
  expect(after).toBe(before + 1);
  const digest = await emailBody(email, 'digest');
  expect(digest).toContain('Galway dwellings');
  expect(digest).toMatch(/\/application\/galway-county\/\S+\?utm_source=digest/);
  const [{ open }] = await db`select count(*)::int open from alert_matches where alert_id = ${alertId} and sent_at is null`;
  expect(open).toBe(0);
});

test('one-click unsubscribe pauses alerts', async ({ request }) => {
  const [u] = await db`select digest_unsub_token t from users where id = ${userId}`;
  expect((await request.post(`/api/unsubscribe?u=${userId}&t=${'0'.repeat(32)}`)).status()).toBe(400);
  expect((await request.post(`/api/unsubscribe?u=${userId}&t=${u.t}`)).status()).toBe(200);
  const [{ active }] = await db`select count(*)::int active from alerts where user_id = ${userId} and active`;
  expect(active).toBe(0);
});

test('data export and account deletion', async () => {
  const exp = await page.request.get('/api/account/export');
  expect(exp.status()).toBe(200);
  const data = await exp.json();
  expect(JSON.stringify(data)).toContain(email);
  expect(JSON.stringify(data)).not.toContain('password_hash');
  await page.goto('/dashboard/account');
  await page.getByLabel('Type your email to confirm').fill('wrong@example.com');
  await page.getByRole('button', { name: 'Delete my account' }).click();
  await expect(page.getByText('Type your email address exactly')).toBeVisible();
  // A live subscription must be cancelled first; with no reachable Stripe account the deletion is refused, not half-done.
  await page.getByLabel('Type your email to confirm').fill(email);
  await page.getByRole('button', { name: 'Delete my account' }).click();
  await expect(page.getByText('We couldn’t cancel your subscription automatically')).toBeVisible();
  expect(await db`select 1 from users where email = ${email}`).toHaveLength(1);
  // Once Stripe reports the subscription cancelled, deletion goes through.
  const ended = { id: 'evt_e2e_2', type: 'customer.subscription.deleted', created: Math.floor(Date.now() / 1000) + 5, data: { object: {
    id: 'sub_e2e_1', customer: 'cus_e2e_1', status: 'canceled', metadata: { user_id: userId, plan_code: 'pro' }, items: { data: [] } } } };
  expect((await sendWebhook(page.request, ended)).status()).toBe(200);
  await page.getByLabel('Type your email to confirm').fill(email);
  await page.getByRole('button', { name: 'Delete my account' }).click();
  await page.waitForURL((u) => u.pathname === '/');
  const rows = await db`select 1 from users where email = ${email}`;
  expect(rows).toHaveLength(0);
});
