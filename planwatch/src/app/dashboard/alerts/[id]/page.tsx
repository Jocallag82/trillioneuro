import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { getPlan } from '@/lib/plans';
import { getCouncils } from '@/lib/queries';
import { previewAlert, type AlertRow } from '@/lib/alerts';
import { CATEGORIES, shortTitle } from '@/lib/planning';
import { appPath } from '@/lib/paths';
import { AlertForm } from '@/components/AlertForm';
import { Notice } from '@/components/ui';
import { fmtDate } from '@/lib/util';
import { deleteAlert } from '../actions';

export const metadata: Metadata = { title: 'Edit alert', robots: { index: false } };

export default async function EditAlert({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string; saved?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const u = await requireUser({ next: `/dashboard/alerts/${id}` });
  const [a] = await sql<AlertRow[]>`select * from alerts where id = ${id} and user_id = ${u.id}`;
  if (!a) notFound();
  const [plan, councils] = await Promise.all([getPlan(u.plan), getCouncils()]);
  const criteria = { ...a, council_ids: a.council_ids.map(Number), radius_km: a.radius_km === null ? null : Number(a.radius_km), min_floor_area: a.min_floor_area === null ? null : Number(a.min_floor_area) };
  const preview = await previewAlert(sql as never, criteria, 30);
  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_22rem]">
      <div>
        {sp.created && <Notice kind="ok">Alert created. New matches will arrive in your {a.frequency === 'daily' ? 'daily' : 'Monday'} digest.</Notice>}
        {sp.saved && <Notice kind="ok">Saved.</Notice>}
        <h1 className="my-6 text-2xl">Edit alert</h1>
        <AlertForm councils={councils.map((c) => ({ value: String(c.id), label: c.short_name }))} categories={[...CATEGORIES.map((c) => ({ value: c.slug, label: c.plural })), { value: 'other', label: 'Everything else' }]}
          canDaily={plan.daily_digest} maxRecipients={plan.max_recipients} d={{ ...criteria, id: a.id }} />
        <form action={deleteAlert} className="mt-8"><input type="hidden" name="id" value={a.id} /><button className="btn btn-ghost btn-sm text-danger" type="submit">Delete this alert</button></form>
      </div>
      <aside className="card h-fit p-5">
        <p className="font-bold">Preview: last 30 days</p>
        <p className="mt-1 text-3xl font-extrabold">{preview.total}</p>
        <p className="text-sm text-muted">applications would have matched{preview.total > 150 ? ' — consider narrowing it' : ''}.</p>
        <ul className="mt-4 space-y-3 text-sm">
          {preview.sample.map((x) => <li key={x.id}><Link className="font-semibold underline" href={appPath(x.council_slug, x.app_number)}>{shortTitle(x.description, 80)}</Link><br /><span className="text-muted">{x.council_name} · {fmtDate(x.received_date)}</span></li>)}
        </ul>
        {plan.csv_export ? <a className="btn btn-ghost btn-sm mt-4" href={`/api/export/${a.id}?days=90`}>Download CSV (90 days)</a> : <p className="mt-4 text-xs text-muted">CSV export is part of Pro. <Link className="underline" href="/dashboard/billing">Upgrade</Link></p>}
      </aside>
    </div>
  );
}
