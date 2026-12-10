import 'server-only';
import type Stripe from 'stripe';
import { sql } from './db';
import type { Tx } from './db';
import { env } from './env';
import { audit } from './audit';
import { sendEmail, templates } from './email';
import { stripe } from './stripe';

type Obj = Record<string, any>;

const ts = (s: number | null | undefined) => (s ? new Date(s * 1000) : null);
const idOf = (v: unknown): string | null => (typeof v === 'string' ? v : v && typeof v === 'object' && 'id' in v ? String((v as Obj).id) : null);
const PLAN_CODES = new Set(['pro', 'business']);

function periodEnd(sub: Obj): Date | null {
  // Newer API versions moved the billing period onto subscription items.
  return ts(sub.current_period_end ?? sub.items?.data?.[0]?.current_period_end);
}

export type ProcessResult = 'processed' | 'duplicate' | 'ignored';

/**
 * Applies one verified Stripe event. Idempotent: the event id is claimed inside the same
 * transaction as its effects, so a redelivered event is a no-op and a failed one can retry.
 * Access is granted ONLY here — never from the browser's success redirect.
 */
export async function processStripeEvent(event: Stripe.Event | Obj): Promise<ProcessResult> {
  const ev = event as Obj;
  return sql.begin(async (tx) => {
    const claimed = await tx`insert into stripe_events (id, type) values (${ev.id}, ${ev.type}) on conflict (id) do nothing returning id`;
    if (!claimed.length) {
      const [prev] = await tx<{ processed_at: Date | null }[]>`select processed_at from stripe_events where id = ${ev.id} for update`;
      if (prev?.processed_at) return 'duplicate' as const;
    }
    const outcome = await apply(tx, ev);
    await tx`update stripe_events set processed_at = now(), error = null where id = ${ev.id}`;
    return outcome;
  }) as Promise<ProcessResult>;
}

async function apply(tx: Tx, ev: Obj): Promise<ProcessResult> {
  const o = ev.data?.object as Obj;
  switch (ev.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded':
      return onCheckoutCompleted(tx, o, ev);
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
    case 'customer.subscription.paused':
    case 'customer.subscription.resumed':
      return onSubscription(tx, o, ev);
    case 'invoice.paid':
    case 'invoice.payment_succeeded':
      return onInvoicePaid(tx, o);
    case 'invoice.payment_failed':
      return onInvoiceFailed(tx, o);
    case 'charge.refunded':
      return onRefund(tx, o);
    case 'charge.dispute.created':
      return onDispute(tx, o, true);
    case 'charge.dispute.closed':
      return onDispute(tx, o, o.status === 'lost');
    default:
      return 'ignored';
  }
}

async function onCheckoutCompleted(tx: Tx, s: Obj, ev: Obj): Promise<ProcessResult> {
  if (s.mode !== 'subscription') return 'ignored';
  if (!['paid', 'no_payment_required'].includes(s.payment_status)) return 'ignored'; // async methods confirm later
  const [cs] = await tx<{ user_id: string; plan_code: string; billing_interval: string }[]>`
    select user_id, plan_code, billing_interval from checkout_sessions where stripe_session_id = ${s.id}`;
  const userId = cs?.user_id ?? s.metadata?.user_id;
  const plan = cs?.plan_code ?? s.metadata?.plan_code;
  const subId = idOf(s.subscription);
  if (!userId || !subId || !PLAN_CODES.has(plan)) return 'ignored';
  const [user] = await tx<{ id: string; email: string }[]>`select id, email from users where id = ${userId}`;
  if (!user) return 'ignored';
  // The welcome email goes out once per checkout, whichever of checkout/subscription events arrives first.
  const firstCompletion = (await tx`update checkout_sessions set completed_at = now() where stripe_session_id = ${s.id} and completed_at is null returning 1`).length > 0;
  const inserted = await tx`
    insert into subscriptions (user_id, plan_code, billing_interval, stripe_customer_id, stripe_subscription_id, status, amount_cents, currency, last_event_created)
    values (${userId}, ${plan}, ${cs?.billing_interval ?? s.metadata?.interval ?? null}, ${idOf(s.customer)}, ${subId}, 'active', ${s.amount_total ?? null}, ${s.currency ?? 'eur'}, 0)
    on conflict (stripe_subscription_id) do update set
      stripe_customer_id = coalesce(subscriptions.stripe_customer_id, excluded.stripe_customer_id)
    returning (xmax = 0) as inserted`;
  await audit(userId, 'billing.checkout_completed', 'user', userId, { stripe_event: ev.id, subscription: subId, plan }, tx);
  if (firstCompletion || (!cs && inserted[0]?.inserted)) {
    const planName = plan === 'business' ? 'Business' : 'Pro';
    await sendEmail({ to: user.email, template: 'welcome_paid', ...templates.welcomePaid(planName, `${env.appUrl}/dashboard`) });
  }
  return 'processed';
}

async function onSubscription(tx: Tx, sub: Obj, ev: Obj): Promise<ProcessResult> {
  const userId: string | undefined = sub.metadata?.user_id;
  const plan: string | undefined = sub.metadata?.plan_code;
  const [existing] = await tx<{ id: string; user_id: string; last_event_created: string }[]>`
    select id, user_id, last_event_created from subscriptions where stripe_subscription_id = ${sub.id} for update`;
  if (!existing && (!userId || !plan || !PLAN_CODES.has(plan))) return 'ignored';
  // Out-of-order protection: never let an older event overwrite newer state.
  if (existing && Number(existing.last_event_created) > Number(ev.created)) return 'ignored';
  const price = sub.items?.data?.[0]?.price ?? sub.plan;
  const status = ev.type === 'customer.subscription.deleted' ? 'canceled' : String(sub.status);
  const end = periodEnd(sub);
  if (existing) {
    await tx`update subscriptions set
        status = ${status}, current_period_end = coalesce(${end}, current_period_end),
        cancel_at_period_end = ${!!sub.cancel_at_period_end}, canceled_at = ${ts(sub.canceled_at)},
        ended_at = ${ts(sub.ended_at)}, amount_cents = coalesce(${price?.unit_amount ?? null}, amount_cents),
        currency = coalesce(${price?.currency ?? null}, currency),
        plan_code = coalesce(${plan && PLAN_CODES.has(plan) ? plan : null}, plan_code),
        billing_interval = coalesce(${price?.recurring?.interval ?? null}, billing_interval),
        stripe_customer_id = coalesce(stripe_customer_id, ${idOf(sub.customer)}),
        last_event_created = ${ev.created}, updated_at = now()
      where id = ${existing.id}`;
  } else {
    const [u] = await tx`select id from users where id = ${userId!}`;
    if (!u) return 'ignored';
    await tx`insert into subscriptions (user_id, plan_code, billing_interval, stripe_customer_id, stripe_subscription_id, status, amount_cents, currency,
               current_period_end, cancel_at_period_end, canceled_at, ended_at, last_event_created)
             values (${userId!}, ${plan!}, ${price?.recurring?.interval ?? null}, ${idOf(sub.customer)}, ${sub.id}, ${status},
               ${price?.unit_amount ?? null}, ${price?.currency ?? null}, ${end}, ${!!sub.cancel_at_period_end}, ${ts(sub.canceled_at)}, ${ts(sub.ended_at)}, ${ev.created})`;
  }
  const uid = existing?.user_id ?? userId!;
  await audit(null, `billing.subscription_${ev.type.split('.').pop()}`, 'user', uid, { status, cancel_at_period_end: !!sub.cancel_at_period_end, stripe_event: ev.id }, tx);
  return 'processed';
}

async function onInvoicePaid(tx: Tx, inv: Obj): Promise<ProcessResult> {
  const subId = idOf(inv.subscription ?? inv.parent?.subscription_details?.subscription);
  if (!subId) return 'ignored';
  const line = inv.lines?.data?.[0];
  const pEnd = ts(line?.period?.end ?? inv.period_end);
  const r = await tx`update subscriptions set payment_failed_at = null,
               current_period_end = greatest(coalesce(current_period_end, ${pEnd}), coalesce(${pEnd}, current_period_end)),
               status = case when status in ('past_due', 'incomplete') then 'active' else status end, updated_at = now()
             where stripe_subscription_id = ${subId} returning id`;
  return r.length ? 'processed' : 'ignored';
}

async function onInvoiceFailed(tx: Tx, inv: Obj): Promise<ProcessResult> {
  const subId = idOf(inv.subscription ?? inv.parent?.subscription_details?.subscription);
  if (!subId) return 'ignored';
  const [sub] = await tx<{ user_id: string; email: string }[]>`
    with s as (update subscriptions set payment_failed_at = coalesce(payment_failed_at, now()), updated_at = now()
               where stripe_subscription_id = ${subId} returning user_id)
    select s.user_id, u.email from s join users u on u.id = s.user_id`;
  if (!sub) return 'ignored';
  await audit(null, 'billing.payment_failed', 'user', sub.user_id, { invoice: inv.id }, tx);
  await sendEmail({ to: sub.email, template: 'payment_failed', ...templates.paymentFailed(`${env.appUrl}/dashboard/billing`) });
  return 'processed';
}

async function subscriptionForCustomer(tx: Tx, customerId: string | null) {
  if (!customerId) return null;
  const [r] = await tx<{ id: string; user_id: string }[]>`select id, user_id from subscriptions where stripe_customer_id = ${customerId} order by created_at desc limit 1`;
  return r ?? null;
}

async function onRefund(tx: Tx, charge: Obj): Promise<ProcessResult> {
  // Only a full refund ends access; partial refunds (goodwill credits) do not.
  if (!charge.refunded) return 'ignored';
  const sub = await subscriptionForCustomer(tx, idOf(charge.customer));
  if (!sub) return 'ignored';
  await tx`update subscriptions set refunded_at = now(), updated_at = now() where id = ${sub.id}`;
  await audit(null, 'billing.refunded', 'user', sub.user_id, { charge: charge.id }, tx);
  return 'processed';
}

async function onDispute(tx: Tx, dispute: Obj, suspend: boolean): Promise<ProcessResult> {
  let customerId: string | null = idOf(dispute.customer);
  const chargeId = idOf(dispute.charge);
  if (!customerId && chargeId && env.stripeSecretKey) {
    try { customerId = idOf((await stripe().charges.retrieve(chargeId)).customer); } catch { /* fall through */ }
  }
  const sub = await subscriptionForCustomer(tx, customerId);
  if (!sub) return 'ignored';
  await tx`update subscriptions set disputed_at = ${suspend ? new Date() : null}, updated_at = now() where id = ${sub.id}`;
  await audit(null, suspend ? 'billing.payment_disputed' : 'billing.dispute_won', 'user', sub.user_id, { dispute: dispute.id }, tx);
  return 'processed';
}
