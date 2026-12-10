import type { Metadata } from 'next';
import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { getPlan, usageFor } from '@/lib/plans';
import { getCouncils } from '@/lib/queries';
import { CATEGORIES } from '@/lib/planning';
import { AlertForm } from '@/components/AlertForm';
import { Notice } from '@/components/ui';

export const metadata: Metadata = { title: 'New alert', robots: { index: false } };

export default async function NewAlert({ searchParams }: { searchParams: Promise<{ lat?: string; lng?: string; council?: string; category?: string; q?: string }> }) {
  const sp = await searchParams;
  const u = await requireUser({ next: '/dashboard/alerts/new' });
  const [plan, usage, councils] = await Promise.all([getPlan(u.plan), usageFor(u.id), getCouncils()]);
  const pre = councils.find((c) => c.slug === sp.council);
  const lat = Number(sp.lat), lng = Number(sp.lng);
  return (
    <div className="max-w-3xl">
      <h1 className="mb-6 text-2xl">New alert</h1>
      {usage.alerts >= plan.max_alerts ? (
        <Notice kind="warn">Your {plan.name} plan includes {plan.max_alerts} alert{plan.max_alerts === 1 ? '' : 's'}. <Link className="underline" href="/dashboard/billing">Upgrade</Link> or delete an alert first.</Notice>
      ) : (
        <AlertForm councils={councils.map((c) => ({ value: String(c.id), label: c.short_name }))} categories={[...CATEGORIES.map((c) => ({ value: c.slug, label: c.plural })), { value: 'other', label: 'Everything else' }]}
          canDaily={plan.daily_digest} maxRecipients={plan.max_recipients}
          d={{ name: pre ? `${pre.short_name} applications` : 'My alert', council_ids: pre ? [Number(pre.id)] : [], categories: sp.category ? [sp.category] : [], keywords: sp.q ? [sp.q.slice(0, 60)] : [], exclude_keywords: [],
            min_units: null, min_floor_area: null, center_lat: Number.isFinite(lat) && sp.lat ? lat : null, center_lng: Number.isFinite(lng) && sp.lng ? lng : null, radius_km: sp.lat ? 1 : null,
            include_decisions: false, frequency: plan.daily_digest ? 'daily' : 'weekly', recipients: [], active: true }} />
      )}
    </div>
  );
}
