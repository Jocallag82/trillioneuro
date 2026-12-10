import { test, expect } from '@playwright/test';
import { createUser, db, login } from './helpers';

test.describe.configure({ mode: 'serial' });

test('cron endpoints require the secret', async ({ request }) => {
  expect((await request.get('/api/cron/daily')).status()).toBe(401);
  expect((await request.get('/api/cron/daily', { headers: { Authorization: 'Bearer wrong-secret' } })).status()).toBe(401);
  expect((await request.get('/api/cron/ingest?days=1', { headers: { Authorization: 'Bearer e2e-cro' } })).status()).toBe(401);
});

test('security headers and private-page indexing rules', async ({ request }) => {
  const r = await request.get('/');
  const h = r.headers();
  expect(h['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(h['x-content-type-options']).toBe('nosniff');
  expect(h['referrer-policy']).toBeTruthy();
  for (const path of ['/dashboard', '/search?q=x', '/login']) {
    const p = await request.get(path, { maxRedirects: 0 });
    expect(p.headers()['x-robots-tag'], path).toContain('noindex');
  }
});

test('session cookie is HttpOnly and SameSite; sign-in never redirects off-site', async ({ page, context }) => {
  await createUser('member@example.com', 'member-password-123');
  await login(page, 'member@example.com', 'member-password-123', 'https://evil.example/phish');
  expect(new URL(page.url()).host).toBe('localhost:3400');
  const cookie = (await context.cookies()).find((c) => c.name === 'pw_session')!;
  expect(cookie.httpOnly).toBe(true);
  expect(cookie.sameSite).toBe('Lax');
  await context.clearCookies();
  await login(page, 'member@example.com', 'member-password-123', '//evil.example');
  expect(new URL(page.url()).host).toBe('localhost:3400');
  await context.clearCookies();
  await login(page, 'member@example.com', 'member-password-123', '/%09/evil.example'); // tab trick
  expect(new URL(page.url()).host).toBe('localhost:3400');
});

test('admin area is closed to normal users and open to admins', async ({ page }) => {
  await login(page, 'member@example.com', 'member-password-123');
  await page.goto('/admin');
  expect(new URL(page.url()).pathname).toBe('/dashboard');
  await createUser('boss@example.com', 'boss-password-123', 'admin');
  await page.context().clearCookies();
  await login(page, 'boss@example.com', 'boss-password-123', '/admin');
  await expect(page).toHaveURL(/\/admin/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/Admin/i);
  for (const tab of ['jobs', 'users', 'requests', 'data', 'email']) {
    expect((await page.goto(`/admin?tab=${tab}`))?.status(), tab).toBe(200);
  }
});

test("users cannot read or export another user's alert", async ({ page }) => {
  const victim = await createUser('victim@example.com', 'victim-password-123');
  const [a] = await db`insert into alerts (user_id, name) values (${victim}, 'Secret alert') returning id::text`;
  const attacker = await createUser('attacker@example.com', 'attacker-password-123');
  await db`insert into subscriptions (user_id, plan_code, status) values (${attacker}, 'business', 'active')`;
  await page.context().clearCookies();
  await login(page, 'attacker@example.com', 'attacker-password-123');
  expect((await page.request.get(`/api/export/${a.id}`)).status()).toBe(404);
  const res = await page.goto(`/dashboard/alerts/${a.id}`);
  expect(res?.status()).toBe(404);
  await expect(page.getByText('Secret alert')).toHaveCount(0);
});

test('signed-out users are sent to sign in and APIs refuse them', async ({ page, request }) => {
  await page.context().clearCookies();
  await page.goto('/dashboard/tracked');
  await expect(page).toHaveURL(/\/login\?next=%2Fdashboard%2Ftracked/);
  expect((await request.get('/api/account/export')).status()).toBe(401);
});

test('repeated wrong passwords are rate limited', async ({ page }) => {
  await createUser('target@example.com', 'target-password-123');
  let limited = false;
  for (let i = 0; i < 10 && !limited; i++) {
    await page.goto('/login');
    await page.getByLabel('Email').fill('target@example.com');
    await page.getByLabel('Password').fill(`wrong-password-${i}`);
    await page.getByRole('button', { name: 'Sign in' }).click();
    // Next's route announcer is also role=alert: wait for the form's own (non-empty) message.
    const msg = await page.getByRole('alert').filter({ hasText: /\w/ }).first().textContent();
    limited = /too many/i.test(msg ?? '');
  }
  expect(limited).toBe(true);
});
