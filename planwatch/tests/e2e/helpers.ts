import crypto from 'node:crypto';
import postgres from 'postgres';
import Stripe from 'stripe';
import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { E2E_DB } from '../../playwright.config';

export const db = postgres(E2E_DB, { max: 2, onnotice: () => {}, connection: { search_path: 'planwatch,public' } });
export const BASE = 'http://localhost:3400';
export const CRON = { Authorization: 'Bearer e2e-cron' };
const WEBHOOK_SECRET = 'whsec_e2e_test_secret';

export function scrypt(pw: string) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(pw.normalize('NFKC'), salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return `scrypt$16384$8$1$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function createUser(email: string, password: string, role: 'user' | 'admin' = 'user') {
  const [u] = await db<{ id: string }[]>`insert into users (email, password_hash, display_name, role, email_verified_at)
    values (${email}, ${scrypt(password)}, 'E2E User', ${role}, now())
    on conflict (email) do update set role = excluded.role returning id::text`;
  return u.id;
}

export async function emailBody(to: string, template: string): Promise<string> {
  for (let i = 0; i < 40; i++) {
    const [m] = await db<{ body_text: string }[]>`select body_text from email_outbox where to_email = ${to} and template = ${template} order by id desc limit 1`;
    if (m) return m.body_text;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no ${template} email for ${to}`);
}

export const linkIn = (body: string) => body.match(/http:\/\/localhost:3400(\/\S+)/)?.[1] ?? '';

export async function login(page: Page, email: string, password: string, next?: string) {
  await page.goto(next ? `/login?next=${encodeURIComponent(next)}` : '/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}

export async function sendWebhook(request: APIRequestContext, event: Record<string, unknown>, secret = WEBHOOK_SECRET) {
  const payload = JSON.stringify(event);
  const header = Stripe.webhooks.generateTestHeaderString({ payload, secret });
  return request.post('/api/stripe/webhook', { data: payload, headers: { 'stripe-signature': header, 'content-type': 'application/json' } });
}

export async function runCron(request: APIRequestContext) {
  const r = await request.get('/api/cron/daily', { headers: CRON, timeout: 120_000 });
  expect(r.status(), await r.text()).toBe(200);
  return r.json();
}
