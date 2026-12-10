import type { Metadata } from 'next';
import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { sql } from '@/lib/db';
import { Notice, Stat } from '@/components/ui';
import { SubmitButton } from '@/components/SubmitButton';
import { emailConfigured } from '@/lib/email';
import { paymentsStatus } from '@/lib/env';
import { fmtDate, fmtEuro, fmtNum } from '@/lib/util';
import { closeRequest, runPipelineNow, setHidden, setUserStatus } from './actions';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Admin', robots: { index: false } };

const TABS = ['overview', 'jobs', 'users', 'requests', 'data', 'email'] as const;

export default async function Admin({ searchParams }: { searchParams: Promise<{ tab?: string; error?: string; ok?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const tab = (TABS as readonly string[]).includes(sp.tab ?? '') ? sp.tab : 'overview';
  const [k] = await sql<{ users: number; verified: number; pro: number; business: number; alerts: number; tracked: number; apps: number; apps7: number; open_requests: number; mrr: number; failed_mail: number }[]>`
    select (select count(*)::int from users) users, (select count(*)::int from users where email_verified_at is not null) verified,
      (select count(*)::int from users u where effective_plan(u.id) = 'pro') pro, (select count(*)::int from users u where effective_plan(u.id) = 'business') business,
      (select count(*)::int from alerts where active) alerts, (select count(*)::int from tracked_applications) tracked,
      (select count(*)::int from applications) apps, (select count(*)::int from applications where first_seen_at > now() - interval '7 days') apps7,
      (select count(*)::int from data_requests where status = 'open') open_requests,
      (select coalesce(sum(case when billing_interval = 'year' then amount_cents / 12 else amount_cents end), 0)::int from subscriptions where status in ('active', 'trialing', 'past_due') and refunded_at is null and disputed_at is null) mrr,
      (select count(*)::int from email_outbox where sent_at is null and attempts > 0 and created_at > now() - interval '7 days') failed_mail`;
  return (
    <div className="container-x py-8">
      <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl">Admin</h1>
        <nav className="flex flex-wrap gap-1 text-sm">{TABS.map((t) => <Link key={t} href={`/admin?tab=${t}`} className={`rounded-md px-3 py-1.5 capitalize ${t === tab ? 'bg-navy text-white' : 'hover:bg-paper-2'}`}>{t}</Link>)}</nav></div>
      {sp.error && <div className="mt-4"><Notice kind="error">Not found.</Notice></div>}
      {sp.ok && <div className="mt-4"><Notice kind="ok">Done.</Notice></div>}
      {tab === 'overview' && (
        <div className="mt-6 grid gap-3 sm:grid-cols-4">
          <Stat label="MRR (est.)" value={fmtEuro(k.mrr)} hint={`${k.pro} Pro · ${k.business} Business`} />
          <Stat label="Users" value={fmtNum(k.users)} hint={`${fmtNum(k.verified)} verified`} />
          <Stat label="Active alerts" value={fmtNum(k.alerts)} hint={`${fmtNum(k.tracked)} tracked applications`} />
          <Stat label="Applications" value={fmtNum(k.apps)} hint={`${fmtNum(k.apps7)} new in 7 days`} />
          <Stat label="Open requests" value={k.open_requests} hint="GDPR: reply within 1 month" />
          <Stat label="Failed emails (7d)" value={k.failed_mail} />
          <Stat label="Payments" value={paymentsStatus().mode} />
          <Stat label="Email provider" value={emailConfigured() ? 'on' : 'outbox only'} />
        </div>
      )}
      {tab === 'jobs' && <Jobs />}
      {tab === 'users' && <Users />}
      {tab === 'requests' && <Requests />}
      {tab === 'data' && (
        <form action={setHidden} className="card mt-6 grid max-w-2xl gap-3 p-5">
          <p className="font-bold">Hide or restore an application page</p>
          <label className="field"><span className="label">Council slug</span><input name="council" className="input" placeholder="cork-county" required /></label>
          <label className="field"><span className="label">Application number</span><input name="ref" className="input" required /></label>
          <label className="field"><span className="label">Reason (kept in audit log)</span><input name="reason" className="input" placeholder="GDPR objection, request #…" /></label>
          <div className="flex gap-2"><button className="btn btn-danger" name="hide" value="1">Hide</button><button className="btn btn-ghost" name="hide" value="0">Restore</button></div>
        </form>
      )}
      {tab === 'email' && <Email />}
      <form action={runPipelineNow} className="mt-10"><SubmitButton className="btn btn-ghost btn-sm" pendingText="Running (up to 5 minutes)…">Run the daily pipeline now</SubmitButton></form>
    </div>
  );
}

async function Jobs() {
  const runs = await sql<{ job: string; started_at: Date; finished_at: Date | null; status: string; detail: Record<string, unknown>; error: string | null }[]>`
    select job, started_at, finished_at, status, detail, error from job_runs order by started_at desc limit 60`;
  return (
    <table className="table card mt-6"><thead><tr><th>Job</th><th>Started</th><th>Status</th><th>Detail</th></tr></thead><tbody>
      {runs.map((r, i) => <tr key={i}><td>{r.job}</td><td>{new Date(r.started_at).toLocaleString('en-IE', { timeZone: 'Europe/Dublin' })}</td>
        <td><span className={`badge ${r.status === 'ok' ? 'badge-ok' : r.status === 'error' ? 'badge-danger' : 'badge-notice'}`}>{r.status}</span></td>
        <td className="max-w-xl break-words font-mono text-xs">{r.error ?? JSON.stringify(r.detail)}</td></tr>)}
    </tbody></table>
  );
}

async function Users() {
  const users = await sql<{ id: string; email: string; display_name: string; company: string | null; status: string; plan: string; created_at: Date; verified: boolean; alerts: number }[]>`
    select u.id, u.email, u.display_name, u.company, u.status, effective_plan(u.id) plan, u.created_at, u.email_verified_at is not null verified,
           (select count(*)::int from alerts a where a.user_id = u.id) alerts
    from users u order by u.created_at desc limit 200`;
  return (
    <table className="table card mt-6"><thead><tr><th>Email</th><th>Name / company</th><th>Plan</th><th>Alerts</th><th>Joined</th><th>Status</th></tr></thead><tbody>
      {users.map((u) => <tr key={u.id}><td>{u.email}{!u.verified && <span className="badge badge-muted ml-1">unverified</span>}</td><td>{u.display_name}{u.company ? ` · ${u.company}` : ''}</td><td>{u.plan}</td><td>{u.alerts}</td><td>{fmtDate(u.created_at)}</td>
        <td><form action={setUserStatus}><input type="hidden" name="id" value={u.id} /><input type="hidden" name="status" value={u.status === 'active' ? 'suspended' : 'active'} />
          <button className="btn btn-ghost btn-sm" type="submit">{u.status === 'active' ? 'Suspend' : 'Reactivate'}</button></form></td></tr>)}
    </tbody></table>
  );
}

async function Requests() {
  const rows = await sql<{ id: string; email: string; kind: string; details: string; application_ref: string | null; status: string; created_at: Date }[]>`
    select id, email, kind, details, application_ref, status, created_at from data_requests order by status, created_at desc limit 200`;
  return (
    <ul className="mt-6 grid gap-3">{rows.map((r) => (
      <li key={r.id} className="card p-4"><div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{r.kind} · {r.email} · {fmtDate(r.created_at)}</p>
        {r.status === 'open' ? <form action={closeRequest}><input type="hidden" name="id" value={r.id} /><button className="btn btn-ghost btn-sm" type="submit">Mark closed</button></form> : <span className="badge badge-muted">closed</span>}</div>
        {r.application_ref && <p className="text-sm">Application: {r.application_ref}</p>}<p className="mt-2 whitespace-pre-line text-sm text-ink-2">{r.details}</p></li>))}
      {rows.length === 0 && <li className="card p-4 text-muted">No requests.</li>}</ul>
  );
}

async function Email() {
  const rows = await sql<{ to_email: string; subject: string; template: string; sent_at: Date | null; error: string | null; attempts: number; created_at: Date }[]>`
    select to_email, subject, template, sent_at, error, attempts, created_at from email_outbox order by created_at desc limit 100`;
  return (
    <table className="table card mt-6"><thead><tr><th>When</th><th>To</th><th>Template</th><th>Subject</th><th>Status</th></tr></thead><tbody>
      {rows.map((r, i) => <tr key={i}><td>{fmtDate(r.created_at)}</td><td>{r.to_email}</td><td>{r.template}</td><td>{r.subject}</td><td>{r.sent_at ? 'sent' : r.error ? `failed: ${r.error}` : 'outbox only'}</td></tr>)}
    </tbody></table>
  );
}
