import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { Notice } from '@/components/ui';
import { SubmitButton } from '@/components/SubmitButton';
import { updateProfile, deleteAccount } from '@/lib/account-actions';

export const metadata: Metadata = { title: 'Account', robots: { index: false } };

export default async function Account({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const sp = await searchParams;
  const u = await requireUser({ next: '/dashboard/account' });
  const [p] = await sql<{ company: string | null }[]>`select company from users where id = ${u.id}`;
  return (
    <div className="max-w-2xl space-y-8">
      {sp.saved && <Notice kind="ok">Saved.</Notice>}
      {sp.error === 'confirm' && <Notice kind="error">Type your email address exactly to confirm deletion.</Notice>}
      {sp.error === 'stripe' && <Notice kind="error">We couldn’t cancel your subscription automatically. Please contact us and we’ll delete your account.</Notice>}
      <section className="card p-6">
        <h1 className="text-2xl">Account</h1>
        <form action={updateProfile} className="mt-4 space-y-4">
          <label className="field"><span className="label">Name</span><input name="display_name" defaultValue={u.display_name} maxLength={80} className="input" required /></label>
          <label className="field"><span className="label">Company</span><input name="company" defaultValue={p?.company ?? ''} maxLength={120} className="input" /></label>
          <p className="text-sm text-muted">Email: {u.email}. To change your password, use <a className="underline" href="/forgot-password">reset password</a>.</p>
          <SubmitButton className="btn btn-primary" pendingText="Saving…">Save</SubmitButton>
        </form>
      </section>
      <section className="card p-6">
        <h2 className="text-xl">Your data</h2>
        <p className="mt-2 text-ink-2">Download everything we hold about your account as JSON.</p>
        <a className="btn btn-ghost mt-3" href="/api/account/export">Download my data</a>
      </section>
      <section className="card border-danger/40 p-6">
        <h2 className="text-xl text-danger">Delete account</h2>
        <p className="mt-2 text-ink-2">Cancels any subscription immediately and permanently deletes your account, alerts and tracked applications.</p>
        <form action={deleteAccount} className="mt-4 space-y-3">
          <label className="field"><span className="label">Type your email to confirm</span><input name="confirm" className="input" autoComplete="off" /></label>
          <SubmitButton className="btn btn-danger" pendingText="Deleting…">Delete my account</SubmitButton>
        </form>
      </section>
    </div>
  );
}
