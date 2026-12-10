import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { getPlans } from '@/lib/plans';
import { paymentsStatus } from '@/lib/env';
import { startCheckout, openPortal } from '@/lib/billing-actions';
import { Notice } from '@/components/ui';
import { SubmitButton } from '@/components/SubmitButton';
import { fmtDate, fmtEuro } from '@/lib/util';

export const metadata: Metadata = { title: 'Billing', robots: { index: false } };
const ERRORS: Record<string, string> = {
  payments_off: 'Online payments are not switched on yet. Please try again later.', stripe: 'We couldn’t reach the payment provider. Please try again.',
  already: 'You already have a paid plan — use “Manage subscription” to change it.', no_customer: 'No billing account found yet.', plan: 'Unknown plan.',
};

export default async function Billing({ searchParams }: { searchParams: Promise<{ error?: string; canceled?: string }> }) {
  const sp = await searchParams;
  const u = await requireUser({ next: '/dashboard/billing' });
  const [plans, [sub]] = await Promise.all([getPlans(), sql<{ plan_code: string; status: string; current_period_end: Date | null; cancel_at_period_end: boolean; billing_interval: string | null; stripe_customer_id: string | null }[]>`
    select plan_code, status, current_period_end, cancel_at_period_end, billing_interval, stripe_customer_id from subscriptions where user_id = ${u.id} order by created_at desc limit 1`]);
  const pay = paymentsStatus();
  return (
    <div className="max-w-4xl">
      {sp.error && <Notice kind="error">{ERRORS[sp.error] ?? 'Something went wrong.'}</Notice>}
      {sp.canceled && <Notice kind="info">Checkout cancelled — nothing was charged.</Notice>}
      {pay.mode === 'test' && <div className="mt-3"><Notice kind="warn">Test mode: use card 4242 4242 4242 4242. No real money moves.</Notice></div>}
      <h1 className="my-6 text-2xl">Billing</h1>
      <div className="card p-5">
        <p>Current plan: <strong className="capitalize">{u.plan}</strong></p>
        {sub && <p className="mt-1 text-sm text-ink-2">Subscription {sub.status}{sub.billing_interval ? `, billed ${sub.billing_interval}ly` : ''}{sub.current_period_end ? `; ${sub.cancel_at_period_end ? 'ends' : 'renews'} ${fmtDate(sub.current_period_end)}` : ''}.</p>}
        {sub?.stripe_customer_id && <form action={openPortal} className="mt-4"><SubmitButton className="btn btn-ghost" pendingText="Opening…">Manage subscription, invoices & card</SubmitButton></form>}
      </div>
      {u.plan === 'free' && (
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {plans.filter((p) => p.code !== 'free').map((p) => (
            <section key={p.code} className="card p-5">
              <h2 className="text-xl">{p.name}</h2>
              <p className="mt-1 text-sm text-ink-2">{p.max_alerts} alerts · daily digests · CSV export · track {p.max_tracked} · {p.max_recipients} extra recipients</p>
              <div className="mt-4 flex flex-wrap gap-2">
                {(['month', 'year'] as const).map((iv) => (
                  <form key={iv} action={startCheckout}><input type="hidden" name="plan" value={p.code} /><input type="hidden" name="interval" value={iv} />
                    <SubmitButton className={iv === 'month' ? 'btn btn-primary' : 'btn btn-ghost'} pendingText="Redirecting…">{fmtEuro(iv === 'month' ? p.price_month_cents : p.price_year_cents)} / {iv}</SubmitButton></form>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
      <p className="mt-6 text-sm text-muted">Payments by Stripe. Cancel any time; access runs to the end of the paid period. Prices include VAT where applicable.</p>
    </div>
  );
}
