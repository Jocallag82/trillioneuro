import Link from 'next/link';
import type { AppSummary } from '@/lib/queries';
import { CATEGORY_BY_SLUG, decisionOutcome, shortTitle, submissionDeadline } from '@/lib/planning';
import { appPath } from '@/lib/paths';
import { fmtDate, todayIE } from '@/lib/util';

export function DecisionBadge({ decision, withdrawn }: { decision: string | null; withdrawn?: boolean }) {
  if (withdrawn) return <span className="badge badge-muted">Withdrawn</span>;
  const o = decisionOutcome(decision);
  if (!o) return <span className="badge badge-notice">Awaiting decision</span>;
  return <span className={`badge ${o === 'granted' ? 'badge-ok' : o === 'refused' ? 'badge-danger' : 'badge-muted'}`}>{decision}</span>;
}

export function AppCard({ a, showCouncil = true }: { a: AppSummary; showCouncil?: boolean }) {
  const deadline = !a.decision ? submissionDeadline(a.received_date, a.description)?.date ?? null : null;
  const open = deadline && deadline >= todayIE();
  return (
    <li className="card p-4 transition hover:border-navy/40">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
        {showCouncil && <span className="font-semibold text-ink-2">{a.council_name}</span>}
        <span>Ref {a.app_number}</span>
        <span>· Received {fmtDate(a.received_date)}</span>
        {a.app_type && <span>· {a.app_type}</span>}
      </div>
      <h3 className="mt-1.5 text-base font-bold leading-snug">
        <Link href={appPath(a.council_slug, a.app_number)} className="hover:underline">{shortTitle(a.description, 120)}</Link>
      </h3>
      <p className="mt-1 text-sm text-ink-2">{a.address || 'Address not published'}</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <DecisionBadge decision={a.decision} />
        {open && <span className="badge badge-navy">Observations until ~{fmtDate(deadline)}</span>}
        {a.categories.filter((c) => c !== 'other').slice(0, 3).map((c) => <span key={c} className="badge badge-muted">{CATEGORY_BY_SLUG.get(c)?.label ?? c}</span>)}
      </div>
    </li>
  );
}

export function AppList({ apps, showCouncil = true, empty = 'No applications found.' }: { apps: AppSummary[]; showCouncil?: boolean; empty?: string }) {
  if (!apps.length) return <p className="card p-6 text-muted">{empty}</p>;
  return <ul className="grid gap-3">{apps.map((a) => <AppCard key={a.id} a={a} showCouncil={showCouncil} />)}</ul>;
}
