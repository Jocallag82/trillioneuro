import Link from 'next/link';
import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { getPlan, usageFor } from '@/lib/plans';
import { Notice, Stat } from '@/components/ui';
import { AppList } from '@/components/AppCard';
import type { AppSummary } from '@/lib/queries';
import { fmtDate } from '@/lib/util';

export const metadata: Metadata = { title: 'Dashboard', robots: { index: false } };

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ verified?: string; deleted?: string; denied?: string; upgraded?: string }> }) {
  const sp = await searchParams;
  const u = await requireUser({ next: '/dashboard' });
  const [plan, usage] = await Promise.all([getPlan(u.plan), usageFor(u.id)]);
  const alerts = await sql<{ id: string; name: string; active: boolean; frequency: string; created_at: Date; pending: number; month: number }[]>`
    select a.id, a.name, a.active, a.frequency, a.created_at,
           (select count(*)::int from alert_matches m where m.alert_id = a.id and m.sent_at is null) pending,
           (select count(*)::int from alert_matches m where m.alert_id = a.id and m.matched_at > now() - interval '30 days') as month
    from alerts a where a.user_id = ${u.id} order by a.created_at`;
  const recent = await sql<AppSummary[]>`
    select distinct on (a.id) a.id::text, a.app_number, a.description, a.address, a.status, a.app_type, a.decision, a.categories, a.received_date::text,
           a.decision_date::text, a.residential_units, c.slug council_slug, c.short_name council_name
    from alert_matches m join alerts al on al.id = m.alert_id and al.user_id = ${u.id}
    join applications a on a.id = m.application_id and a.hidden_at is null join councils c on c.id = a.council_id
    order by a.id desc limit 15`;
  return (
    <div className="space-y-8">
      {sp.verified && <Notice kind="ok">Email confirmed — create your first alert below.</Notice>}
      {sp.upgraded && <Notice kind="ok">Thanks! Your plan updates as soon as Stripe confirms the payment (usually seconds).</Notice>}
      {sp.denied && <Notice kind="warn">You don’t have access to that page.</Notice>}
      {sp.deleted && <Notice kind="info">Alert deleted.</Notice>}
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Plan" value={plan.name} hint={plan.code === 'free' ? 'Weekly digests' : 'Daily or weekly digests'} />
        <Stat label="Alerts" value={`${usage.alerts} / ${plan.max_alerts}`} />
        <Stat label="Tracked applications" value={`${usage.tracked} / ${plan.max_tracked}`} />
      </div>
      <section>
        <div className="flex items-center justify-between"><h1 className="text-2xl">Your alerts</h1>
          {usage.alerts < plan.max_alerts ? <Link href="/dashboard/alerts/new" className="btn btn-primary btn-sm">New alert</Link> : <Link href="/dashboard/billing" className="btn btn-notice btn-sm">Upgrade for more alerts</Link>}</div>
        {alerts.length === 0 ? (
          <div className="card mt-4 p-6"><p className="font-semibold">No alerts yet.</p><p className="mt-1 text-ink-2">Tell us which councils, types of development, keywords or area to watch.</p><Link href="/dashboard/alerts/new" className="btn btn-notice mt-4">Create your first alert</Link></div>
        ) : (
          <table className="table mt-4 card"><thead><tr><th>Alert</th><th>Status</th><th>Matches (30 days)</th><th>Waiting for next digest</th><th>Created</th></tr></thead><tbody>
            {alerts.map((a, i) => (
              <tr key={a.id}><td><Link className="font-semibold text-navy underline" href={`/dashboard/alerts/${a.id}`}>{a.name}</Link></td>
                <td>{!a.active ? <span className="badge badge-muted">Paused</span> : i >= plan.max_alerts ? <span className="badge badge-danger">Over plan limit</span> : <span className="badge badge-ok">{a.frequency}</span>}</td>
                <td>{a.month}</td><td>{a.pending}</td><td>{fmtDate(a.created_at)}</td></tr>
            ))}
          </tbody></table>
        )}
      </section>
      <section>
        <h2 className="text-xl">Latest matches</h2>
        <div className="mt-3"><AppList apps={recent} empty="Matches appear here after the next daily sync." /></div>
      </section>
    </div>
  );
}
