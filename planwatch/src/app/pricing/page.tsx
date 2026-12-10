import Link from 'next/link';
import type { Metadata } from 'next';
import { JsonLd, PageHeader } from '@/components/ui';
import { getPlans } from '@/lib/plans';
import { fmtEuro } from '@/lib/util';
import { BRAND } from '@/lib/site';

export const revalidate = 3600;
export const metadata: Metadata = {
  title: 'Pricing — planning application alerts from €0',
  description: 'Free planning alerts for one area. Pro from €19/month: 10 alerts, daily digests, keyword filters, CSV export. Business for teams. Cancel any time.',
  alternates: { canonical: '/pricing' },
};

export default async function Pricing() {
  let plans = await getPlans().catch(() => []);
  if (!plans.length) plans = [];
  const features = (p: (typeof plans)[number]) => [
    `${p.max_alerts} alert${p.max_alerts === 1 ? '' : 's'}`,
    p.daily_digest ? 'Daily or weekly digests' : 'Weekly digest (Mondays)',
    'County, type, keyword & radius filters',
    `Track ${p.max_tracked} applications`,
    p.csv_export ? 'CSV export' : null,
    p.max_recipients ? `Up to ${p.max_recipients} extra recipients per alert` : null,
  ].filter(Boolean) as string[];
  return (
    <div className="container-x py-12">
      <JsonLd data={{ '@context': 'https://schema.org', '@type': 'Product', name: `${BRAND} planning alerts`, brand: BRAND,
        offers: plans.filter((p) => p.price_month_cents > 0).map((p) => ({ '@type': 'Offer', name: p.name, price: (p.price_month_cents / 100).toFixed(2), priceCurrency: 'EUR', category: 'subscription' })) }} />
      <PageHeader eyebrow="Pricing" title="Simple plans. Cancel any time.">Start free. Upgrade when planning leads start paying for themselves — usually with the first job.</PageHeader>
      <div className="grid gap-5 md:grid-cols-3">
        {plans.map((p) => (
          <section key={p.code} className={`card flex flex-col p-6 ${p.code === 'pro' ? 'border-2 border-navy' : ''}`}>
            {p.code === 'pro' && <span className="badge badge-notice mb-2 self-start">Most popular</span>}
            <h2 className="text-xl">{p.name}</h2>
            <p className="mt-2"><span className="text-4xl font-extrabold">{fmtEuro(p.price_month_cents)}</span><span className="text-muted">{p.price_month_cents ? ' / month' : ''}</span></p>
            {p.price_year_cents > 0 && <p className="text-sm text-muted">or {fmtEuro(p.price_year_cents)} / year (2 months free)</p>}
            <ul className="mt-5 flex-1 space-y-2 text-sm">{features(p).map((f) => <li key={f}>✓ {f}</li>)}</ul>
            <Link href={p.code === 'free' ? '/register' : `/register?plan=${p.code}`} className={`btn mt-6 ${p.code === 'pro' ? 'btn-primary' : 'btn-ghost'}`}>{p.code === 'free' ? 'Start free' : `Choose ${p.name}`}</Link>
          </section>
        ))}
      </div>
      <p className="mt-6 text-sm text-muted">Prices in euro. VAT is added where applicable. Business customers can enter a VAT number at checkout. Payments are handled by Stripe; we never see your card details.</p>
    </div>
  );
}
