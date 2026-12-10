// Stripe webhook processing against the test database: entitlement, idempotency, ordering,
// payment failure, refunds and disputes. Events are shaped like Stripe's (API 2025+).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resetDb, testSql } from './db';
import { processStripeEvent } from '@/lib/billing';
import { sql as appSql } from '@/lib/db';

const sql = testSql();
let n = 0;
const ev = (type: string, object: Record<string, unknown>, created?: number) => {
  n++;
  return { id: `evt_${type}_${n}`, type, created: created ?? 1_765_000_000 + n, data: { object } };
};
const plan = async (id: string) => (await sql<{ p: string }[]>`select effective_plan(${id}) p`)[0].p;
const sub = async (id: string) => (await sql`select * from subscriptions where stripe_subscription_id = ${id}`)[0];
const mails = (to: string, template: string) => sql`select subject from email_outbox where to_email = ${to} and template = ${template}`;
async function user(email: string) {
  const [u] = await sql<{ id: string }[]>`insert into users (email, password_hash, display_name, email_verified_at) values (${email}, 'x', 'Test', now()) returning id::text`;
  return u.id;
}
const future = Math.floor(Date.now() / 1000) + 30 * 86400;
const subscriptionObj = (id: string, userId: string, planCode: string, extra: Record<string, unknown> = {}) => ({
  id, customer: 'cus_' + id, status: 'active', cancel_at_period_end: false, canceled_at: null, ended_at: null,
  metadata: { user_id: userId, plan_code: planCode },
  items: { data: [{ current_period_end: future, price: { unit_amount: planCode === 'business' ? 4900 : 1900, currency: 'eur', recurring: { interval: 'month' } } }] },
  ...extra,
});

let alice: string;
beforeAll(async () => {
  await resetDb();
  alice = await user('alice@example.com');
  await sql`insert into checkout_sessions (stripe_session_id, user_id, plan_code, billing_interval) values ('cs_a', ${alice}, 'pro', 'month')`;
});
afterAll(async () => { await sql.end(); await appSql.end(); });

describe('stripe webhooks', () => {
  const checkout = (id: string, subId: string, meta: Record<string, string>, extra: Record<string, unknown> = {}) =>
    ev('checkout.session.completed', { id, mode: 'subscription', payment_status: 'paid', subscription: subId, customer: 'cus_' + subId, amount_total: 1900, currency: 'eur', metadata: meta, ...extra });

  it('grants the plan on checkout completion and sends one welcome email', async () => {
    const e = checkout('cs_a', 'sub_a', { user_id: alice, plan_code: 'pro' });
    expect(await processStripeEvent(e)).toBe('processed');
    expect(await plan(alice)).toBe('pro');
    expect((await sub('sub_a')).status).toBe('active');
    expect(await processStripeEvent(e)).toBe('duplicate');
    expect(await mails('alice@example.com', 'welcome_paid')).toHaveLength(1);
    const [cs] = await sql`select completed_at from checkout_sessions where stripe_session_id = 'cs_a'`;
    expect(cs.completed_at).not.toBeNull();
  });

  it('waits for asynchronous payments to clear', async () => {
    const e = checkout('cs_async', 'sub_async', { user_id: alice, plan_code: 'pro' }, { payment_status: 'unpaid' });
    expect(await processStripeEvent(e)).toBe('ignored');
    expect(await sub('sub_async')).toBeUndefined();
  });

  it('ignores checkouts for unknown plans or users', async () => {
    expect(await processStripeEvent(checkout('cs_x', 'sub_x', { user_id: alice, plan_code: 'free' }))).toBe('ignored');
    expect(await processStripeEvent(checkout('cs_y', 'sub_y', { user_id: '00000000-0000-4000-8000-000000000000', plan_code: 'pro' }))).toBe('ignored');
    expect(await processStripeEvent(ev('product.created', { id: 'prod_1' }))).toBe('ignored');
  });

  it('applies subscription updates in order and ignores stale events', async () => {
    expect(await processStripeEvent(ev('customer.subscription.updated', subscriptionObj('sub_a', alice, 'pro', { cancel_at_period_end: true }), 1_765_100_000))).toBe('processed');
    let s = await sub('sub_a');
    expect(s.cancel_at_period_end).toBe(true);
    expect(s.current_period_end.getTime()).toBe(future * 1000);
    expect(s.amount_cents).toBe(1900);
    expect(await processStripeEvent(ev('customer.subscription.updated', subscriptionObj('sub_a', alice, 'pro', { status: 'past_due' }), 1_765_050_000))).toBe('ignored');
    s = await sub('sub_a');
    expect(s.status).toBe('active');
  });

  it('flags failed renewals, emails the customer, and clears the flag when paid', async () => {
    expect(await processStripeEvent(ev('invoice.payment_failed', { id: 'in_1', subscription: 'sub_a' }))).toBe('processed');
    expect((await sub('sub_a')).payment_failed_at).not.toBeNull();
    expect(await mails('alice@example.com', 'payment_failed')).toHaveLength(1);
    // Newer API versions put the subscription under parent.subscription_details.
    expect(await processStripeEvent(ev('invoice.paid', { id: 'in_2', parent: { subscription_details: { subscription: 'sub_a' } }, lines: { data: [{ period: { end: future + 86400 } }] } }))).toBe('processed');
    const s = await sub('sub_a');
    expect(s.payment_failed_at).toBeNull();
    expect(s.current_period_end.getTime()).toBe((future + 86400) * 1000);
  });

  it('ends access on cancellation', async () => {
    expect(await processStripeEvent(ev('customer.subscription.deleted', subscriptionObj('sub_a', alice, 'pro', { status: 'canceled' }), 1_765_200_000))).toBe('processed');
    expect((await sub('sub_a')).status).toBe('canceled');
    expect(await plan(alice)).toBe('free');
  });

  it('sends the welcome email even when the subscription event arrives before the checkout event', async () => {
    const bob = await user('bob@example.com');
    await sql`insert into checkout_sessions (stripe_session_id, user_id, plan_code, billing_interval) values ('cs_b', ${bob}, 'business', 'year')`;
    expect(await processStripeEvent(ev('customer.subscription.created', subscriptionObj('sub_b', bob, 'business')))).toBe('processed');
    expect(await plan(bob)).toBe('business');
    expect(await processStripeEvent(checkout('cs_b', 'sub_b', { user_id: bob, plan_code: 'business' }))).toBe('processed');
    const welcome = await mails('bob@example.com', 'welcome_paid');
    expect(welcome).toHaveLength(1);
    expect(welcome[0].subject).toBe('Welcome to Planwatch Business');
    const [{ c }] = await sql`select count(*)::int c from subscriptions where user_id = ${bob}`;
    expect(c).toBe(1);
  });

  it('ends access on a full refund but not a partial one', async () => {
    expect(await processStripeEvent(ev('charge.refunded', { id: 'ch_1', customer: 'cus_sub_b', refunded: false, amount_refunded: 500 }))).toBe('ignored');
    const bob = (await sub('sub_b')).user_id;
    expect(await plan(bob)).toBe('business');
    expect(await processStripeEvent(ev('charge.refunded', { id: 'ch_1', customer: 'cus_sub_b', refunded: true }))).toBe('processed');
    expect(await plan(bob)).toBe('free');
  });

  it('suspends on a dispute and restores when the dispute is won', async () => {
    const carol = await user('carol@example.com');
    await processStripeEvent(ev('customer.subscription.created', subscriptionObj('sub_c', carol, 'pro')));
    expect(await processStripeEvent(ev('charge.dispute.created', { id: 'dp_1', customer: 'cus_sub_c', charge: 'ch_9' }))).toBe('processed');
    expect(await plan(carol)).toBe('free');
    expect(await processStripeEvent(ev('charge.dispute.closed', { id: 'dp_1', customer: 'cus_sub_c', charge: 'ch_9', status: 'won' }))).toBe('processed');
    expect(await plan(carol)).toBe('pro');
  });

  it('records every processed event', async () => {
    const [{ open }] = await sql`select count(*)::int open from stripe_events where processed_at is null`;
    expect(open).toBe(0);
  });
});
