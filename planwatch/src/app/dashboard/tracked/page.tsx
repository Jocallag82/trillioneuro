import type { Metadata } from 'next';
import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { getPlan } from '@/lib/plans';
import { Notice } from '@/components/ui';
import { DecisionBadge } from '@/components/AppCard';
import { appPath } from '@/lib/paths';
import { shortTitle } from '@/lib/planning';
import { fmtDate } from '@/lib/util';
import { untrack } from '../alerts/actions';

export const metadata: Metadata = { title: 'Tracked applications', robots: { index: false } };

export default async function Tracked({ searchParams }: { searchParams: Promise<{ added?: string; already?: string; limit?: string }> }) {
  const sp = await searchParams;
  const u = await requireUser({ next: '/dashboard/tracked' });
  const plan = await getPlan(u.plan);
  const rows = await sql<{ id: string; app_number: string; description: string; address: string; decision: string | null; status: string | null; received_date: string | null; council_slug: string; council_name: string; withdrawn: boolean }[]>`
    select a.id::text, a.app_number, a.description, a.address, a.decision, a.status, a.received_date::text, c.slug council_slug, c.short_name council_name, a.withdrawn_date is not null withdrawn
    from tracked_applications t join applications a on a.id = t.application_id join councils c on c.id = a.council_id
    where t.user_id = ${u.id} order by t.created_at desc`;
  return (
    <div>
      {sp.added && <Notice kind="ok">Tracking — we’ll email you when its status changes.</Notice>}
      {sp.already && <Notice kind="info">You already track that application.</Notice>}
      {sp.limit && <Notice kind="warn">Your {plan.name} plan tracks up to {plan.max_tracked} applications. <Link className="underline" href="/dashboard/billing">Upgrade</Link> or stop tracking one.</Notice>}
      <h1 className="my-6 text-2xl">Tracked applications <span className="text-base font-normal text-muted">({rows.length} / {plan.max_tracked})</span></h1>
      {rows.length === 0 ? <p className="card p-6 text-ink-2">Open any planning application and press “Track it” to be emailed about decisions, further-information requests and appeals.</p> : (
        <ul className="grid gap-3">{rows.map((r) => (
          <li key={r.id} className="card flex flex-wrap items-start justify-between gap-3 p-4">
            <div><Link className="font-bold hover:underline" href={appPath(r.council_slug, r.app_number)}>{shortTitle(r.description, 100)}</Link>
              <p className="text-sm text-ink-2">{r.address} · {r.council_name} · Ref {r.app_number} · Received {fmtDate(r.received_date)}</p>
              <div className="mt-1 flex gap-2"><DecisionBadge decision={r.decision} withdrawn={r.withdrawn} />{r.status && <span className="badge badge-muted">{r.status}</span>}</div></div>
            <form action={untrack}><input type="hidden" name="application_id" value={r.id} /><button className="btn btn-ghost btn-sm" type="submit">Stop tracking</button></form>
          </li>))}</ul>
      )}
    </div>
  );
}
