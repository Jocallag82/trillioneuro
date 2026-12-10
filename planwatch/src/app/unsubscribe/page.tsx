import type { Metadata } from 'next';
import Link from 'next/link';
import { Notice, PageHeader } from '@/components/ui';
import { SubmitButton } from '@/components/SubmitButton';
import { unsubscribe } from './actions';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Unsubscribe', robots: { index: false } };

export default async function Unsub({ searchParams }: { searchParams: Promise<{ u?: string; t?: string; r?: string; done?: string }> }) {
  const sp = await searchParams;
  return (
    <div className="container-x max-w-xl py-12">
      <PageHeader title="Stop alert emails" />
      {sp.done === 'cc' ? <Notice kind="ok">Done — you won’t receive this account’s alert emails any more.</Notice>
      : sp.done ? <Notice kind="ok">Done — all your alerts are paused and tracked applications removed. You can turn alerts back on in your <Link className="underline" href="/dashboard">dashboard</Link>.</Notice> : (
        <form action={unsubscribe} className="card p-6">
          <input type="hidden" name="u" value={sp.u ?? ''} /><input type="hidden" name="t" value={sp.t ?? ''} />
          {sp.r && <input type="hidden" name="r" value={sp.r} />}
          <p>{sp.r ? `Stop sending alert emails to ${sp.r.slice(0, 200)} from this Planwatch account.` : 'This pauses every alert on the account and stops tracking emails.'}</p>
          <SubmitButton className="btn btn-primary mt-4" pendingText="Working…">Unsubscribe me</SubmitButton>
        </form>
      )}
    </div>
  );
}
