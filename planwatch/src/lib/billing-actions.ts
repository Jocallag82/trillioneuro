'use server';
import { redirect } from 'next/navigation';
import { sql } from './db';
import { env, paymentsStatus } from './env';
import { requireUser } from './auth';
import { stripe } from './stripe';
import { getPlan } from './plans';
import { audit } from './audit';
import { log, errMsg } from './log';

export async function startCheckout(form: FormData) {
  const u = await requireUser();
  const code = String(form.get('plan'));
  const interval = form.get('interval') === 'year' ? 'year' : 'month';
  if (!['pro', 'business'].includes(code)) redirect('/dashboard/billing?error=plan');
  if (!paymentsStatus().enabled) redirect('/dashboard/billing?error=payments_off');
  if (u.plan !== 'free') redirect('/dashboard/billing?error=already');
  const plan = await getPlan(code);
  const amount = interval === 'year' ? plan.price_year_cents : plan.price_month_cents;
  let url: string | null = null;
  try {
    const [existing] = await sql<{ stripe_customer_id: string | null }[]>`select stripe_customer_id from subscriptions where user_id = ${u.id} and stripe_customer_id is not null order by created_at desc limit 1`;
    const session = await stripe().checkout.sessions.create({
      mode: 'subscription',
      ...(existing?.stripe_customer_id ? { customer: existing.stripe_customer_id } : { customer_email: u.email }),
      client_reference_id: u.id,
      line_items: [{ quantity: 1, price_data: { currency: 'eur', unit_amount: amount, recurring: { interval },
        product_data: { name: `Planwatch ${plan.name} (${interval === 'year' ? 'yearly' : 'monthly'})` }, tax_behavior: 'inclusive' } }],
      metadata: { user_id: u.id, plan_code: code, interval },
      subscription_data: { metadata: { user_id: u.id, plan_code: code, interval } },
      allow_promotion_codes: true,
      billing_address_collection: 'auto',
      tax_id_collection: { enabled: true },
      ...(env.stripeAutomaticTax ? { automatic_tax: { enabled: true } } : {}),
      success_url: `${env.appUrl}/dashboard?upgraded=1`,
      cancel_url: `${env.appUrl}/dashboard/billing?canceled=1`,
    });
    await sql`insert into checkout_sessions (stripe_session_id, user_id, plan_code, billing_interval) values (${session.id}, ${u.id}, ${code}, ${interval})`;
    await audit(u.id, 'billing.checkout_started', 'user', u.id, { plan: code, interval });
    url = session.url;
  } catch (e) {
    log('error', 'billing.checkout_failed', { error: errMsg(e) });
    redirect('/dashboard/billing?error=stripe');
  }
  redirect(url ?? '/dashboard/billing?error=stripe');
}

export async function openPortal() {
  const u = await requireUser();
  const [s] = await sql<{ stripe_customer_id: string | null }[]>`select stripe_customer_id from subscriptions where user_id = ${u.id} and stripe_customer_id is not null order by created_at desc limit 1`;
  if (!s?.stripe_customer_id || !paymentsStatus().enabled) redirect('/dashboard/billing?error=no_customer');
  let url: string | null = null;
  try {
    url = (await stripe().billingPortal.sessions.create({ customer: s.stripe_customer_id, return_url: `${env.appUrl}/dashboard/billing` })).url;
  } catch (e) {
    log('error', 'billing.portal_failed', { error: errMsg(e) });
  }
  redirect(url ?? '/dashboard/billing?error=stripe');
}
